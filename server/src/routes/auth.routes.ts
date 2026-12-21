import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
    AUTH_COOKIE_NAME,
    type AuthenticatedRequest,
    requireAuth,
    signAuthToken,
} from "../middleware/auth.js";
import { isProduction } from "../config/env.js";

const router = Router();

const registerSchema = z.object({
    name: z.string().trim().min(2, "Organisation name is required"),
    phone: z.string().trim().min(6, "Valid phone number is required"),
    email: z.string().trim().email("Valid email address is required"),
    password: z.string().min(8, "Password must be at least 8 characters"),
});

const loginSchema = z.object({
    phone: z.string().trim().min(6, "Phone number is required"),
    password: z.string().min(1, "Password is required"),
});

function setAuthCookie(res: Response, token: string): void {
    res.cookie(AUTH_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProduction,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: "/",
    });
}

// Organiser signup only
router.post("/register", async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid input",
        });
        return;
    }

    const { name, phone, email, password } = parsed.data;
    const normalizedEmail = email && email.length > 0 ? email.toLowerCase() : null;

    const existingByPhone = await prisma.user.findUnique({ where: { phone } });
    if (existingByPhone) {
        res.status(409).json({
            success: false,
            message: "An account with this phone number already exists",
        });
        return;
    }

    if (normalizedEmail) {
        const existingByEmail = await prisma.user.findUnique({
            where: { email: normalizedEmail },
        });
        if (existingByEmail) {
            res.status(409).json({
                success: false,
                message: "An account with this email already exists",
            });
            return;
        }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
        data: {
            name,
            phone,
            email: normalizedEmail,
            passwordHash,
            role: "organiser",
        },
        select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            role: true,
        },
    });

    const token = signAuthToken({ userId: user.id, role: user.role });
    setAuthCookie(res, token);

    res.status(201).json({ success: true, user });
});

// Organiser login
router.post("/login", async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid credentials",
        });
        return;
    }

    const { phone, password } = parsed.data;
    const user = await prisma.user.findUnique({ where: { phone } });

    if (!user || !user.isActive) {
        res.status(401).json({ success: false, message: "Invalid phone or password" });
        return;
    }

    if (user.role !== "organiser") {
        res.status(403).json({
            success: false,
            message: "Please use the Admin login portal for administrator accounts",
        });
        return;
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
        res.status(401).json({ success: false, message: "Invalid phone or password" });
        return;
    }

    const token = signAuthToken({ userId: user.id, role: user.role });
    setAuthCookie(res, token);

    res.status(200).json({
        success: true,
        user: {
            id: user.id,
            name: user.name,
            phone: user.phone,
            email: user.email,
            role: user.role,
        },
    });
});

// Admin login only
router.post("/admin/login", async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid credentials",
        });
        return;
    }

    const { phone, password } = parsed.data;
    const user = await prisma.user.findUnique({ where: { phone } });

    if (!user || !user.isActive || user.role !== "admin") {
        res.status(401).json({
            success: false,
            message: "Invalid administrator credentials",
        });
        return;
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
        res.status(401).json({
            success: false,
            message: "Invalid administrator credentials",
        });
        return;
    }

    const token = signAuthToken({ userId: user.id, role: user.role });
    setAuthCookie(res, token);

    res.status(200).json({
        success: true,
        user: {
            id: user.id,
            name: user.name,
            phone: user.phone,
            email: user.email,
            role: user.role,
        },
    });
});

router.post("/logout", (_req, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, { path: "/" });
    res.status(200).json({ success: true });
});

router.get("/me", requireAuth, (req: AuthenticatedRequest, res) => {
    res.status(200).json({ success: true, user: req.authUser });
});

export default router;
