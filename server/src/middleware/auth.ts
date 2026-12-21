import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";

export const AUTH_COOKIE_NAME = "lgc_token";
export const PLAYER_AUTH_COOKIE_NAME = "lgc_player_token";

export interface AuthPayload {
    userId: string;
    role: "admin" | "organiser" | "player";
}

export interface AuthenticatedRequest extends Request {
    authUser?: {
        id: string;
        name: string;
        phone: string | null;
        email: string | null;
        role: "admin" | "organiser" | "player";
    };
}

export function signAuthToken(payload: AuthPayload): string {
    return jwt.sign(payload, env.jwtSecret, { expiresIn: "7d" });
}

async function authenticateFromCookie(
    cookieName: string,
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    const cookieToken = req.cookies?.[cookieName] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7)
        : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
        res.status(401).json({ success: false, message: "Not authenticated" });
        return;
    }

    try {
        const decoded = jwt.verify(token, env.jwtSecret) as AuthPayload;
        const user = await prisma.user.findUnique({
            where: { id: decoded.userId },
            select: {
                id: true,
                name: true,
                phone: true,
                email: true,
                role: true,
                isActive: true,
            },
        });

        if (!user || !user.isActive) {
            res.status(401).json({ success: false, message: "Invalid session" });
            return;
        }

        req.authUser = {
            id: user.id,
            name: user.name,
            phone: user.phone,
            email: user.email,
            role: user.role,
        };
        next();
    } catch {
        res.status(401).json({ success: false, message: "Invalid or expired token" });
    }
}

export async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    return authenticateFromCookie(AUTH_COOKIE_NAME, req, res, next);
}

export async function requirePlayerAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    return authenticateFromCookie(PLAYER_AUTH_COOKIE_NAME, req, res, next);
}

export function requireAdmin(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): void {
    if (!req.authUser || req.authUser.role !== "admin") {
        res.status(403).json({ success: false, message: "Admin access required" });
        return;
    }
    next();
}
