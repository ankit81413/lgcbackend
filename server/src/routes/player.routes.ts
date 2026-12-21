import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
    PLAYER_AUTH_COOKIE_NAME,
    type AuthenticatedRequest,
    requirePlayerAuth,
    signAuthToken,
} from "../middleware/auth.js";
import { env, isProduction } from "../config/env.js";

const router = Router();

function normalizePhone10(raw: string): string {
    const digits = raw.replace(/\D/g, "");
    return digits.length > 10 ? digits.slice(-10) : digits;
}

function setPlayerCookie(res: Response, token: string): void {
    res.cookie(PLAYER_AUTH_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProduction,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: "/",
    });
}

const phoneSchema = z.object({
    phone: z.string().trim().min(6, "Phone number is required"),
});

const verifyOtpSchema = z.object({
    phone: z.string().trim().min(6, "Phone number is required"),
});

const profileSchema = z.object({
    name: z.string().trim().min(2, "Name must be at least 2 characters"),
    nickname: z.string().trim().optional().or(z.literal("")),
    email: z.string().trim().email("Valid email is required"),
    who: z.string().trim().min(1, "Please select who you are"),
    age: z.string().trim().min(1, "Please select your age"),
    pin: z.string().trim().min(4, "Valid pincode is required"),
});

const avatarSchema = z.object({
    avatar: z.string().trim().min(1, "Avatar is required"),
});

const buyRoomSchema = z.object({
    roomId: z.number().int().min(1).max(10),
    amount: z.number().int().min(1),
    paymentId: z.string().trim().min(1, "Razorpay payment ID is required"),
});

const enterRoomSchema = z.object({
    roomId: z.number().int().min(1).max(10),
});

const syncSessionSchema = z.object({
    roomNumber: z.number().int().min(1).max(10),
    currentRound: z.number().int().min(1).max(5),
    currentScreen: z.string().trim().min(1),
    status: z.enum(["in_progress", "completed", "left"]).optional(),
    gameState: z.record(z.string(), z.unknown()).optional(),
});

const PLAYER_SELECT = {
    id: true,
    name: true,
    nickname: true,
    phone: true,
    email: true,
    who: true,
    age: true,
    pin: true,
    avatar: true,
    role: true,
    phoneVerified: true,
    profileCompleted: true,
} as const;

async function expireFinishedScheduledSessionsForUser(userId: string): Promise<void> {
    const activeScheduled = await prisma.soloGameSession.findMany({
        where: {
            userId,
            status: "in_progress",
            allocationId: { startsWith: "scheduled:" },
        },
        select: { id: true, allocationId: true },
    });
    if (activeScheduled.length === 0) return;

    const teamIds = activeScheduled
        .map((s) => s.allocationId?.slice("scheduled:".length) ?? "")
        .filter(Boolean);

    const teams = await prisma.scheduledGameTeam.findMany({
        where: { id: { in: teamIds } },
        select: {
            id: true,
            scheduledGame: {
                select: { id: true, startsAt: true, status: true },
            },
        },
    });
    const teamById = new Map(teams.map((t) => [t.id, t]));
    const nowMs = Date.now();
    const durationMs = env.scheduledGameDurationMinutes * 60 * 1000;

    const expiredSessionIds: string[] = [];
    const finishedGameIds: string[] = [];

    for (const sess of activeScheduled) {
        const teamId = sess.allocationId?.slice("scheduled:".length) ?? "";
        const team = teamById.get(teamId);
        if (!team) {
            expiredSessionIds.push(sess.id);
            continue;
        }
        const endsMs = team.scheduledGame.startsAt.getTime() + durationMs;
        if (team.scheduledGame.status === "Finished" || nowMs > endsMs) {
            expiredSessionIds.push(sess.id);
            if (team.scheduledGame.status !== "Finished" && nowMs > endsMs) {
                finishedGameIds.push(team.scheduledGame.id);
            }
        }
    }

    if (expiredSessionIds.length > 0) {
        await prisma.soloGameSession.updateMany({
            where: { id: { in: expiredSessionIds } },
            data: { status: "completed", used: true },
        });
    }
    if (finishedGameIds.length > 0) {
        await prisma.scheduledGame.updateMany({
            where: { id: { in: Array.from(new Set(finishedGameIds)) } },
            data: { status: "Finished" },
        });
    }
}

async function getRoomStatusForUser(userId: string): Promise<{
    allocatedRooms: number[];
    playedRooms: number[];
    roomCounts: Record<number, number>;
    activeSession: {
        id: string;
        allocationId: string | null;
        roomNumber: number;
        currentRound: number;
        currentScreen: string;
        status: string;
        used: boolean;
        gameState: unknown;
    } | null;
}> {
    await expireFinishedScheduledSessionsForUser(userId);
    const [allocations, activeSession] = await Promise.all([
        prisma.allocatedGame.findMany({
            where: { organiserId: userId },
            select: { room: true, totalGames: true, playedGames: true },
        }),
        prisma.soloGameSession.findFirst({
            where: { userId, status: "in_progress", used: false },
            orderBy: { updatedAt: "desc" },
            select: {
                id: true,
                allocationId: true,
                roomNumber: true,
                currentRound: true,
                currentScreen: true,
                status: true,
                used: true,
                gameState: true,
            },
        }),
    ]);
    const available = new Set<number>();
    const played = new Set<number>();
    const roomCounts: Record<number, number> = {};
    for (const alloc of allocations) {
        const match = /\d+/.exec(alloc.room);
        if (!match) continue;
        const roomNum = Number.parseInt(match[0], 10);
        const remaining = Math.max(0, alloc.totalGames - alloc.playedGames);
        roomCounts[roomNum] = (roomCounts[roomNum] ?? 0) + remaining;
        if (remaining > 0) {
            available.add(roomNum);
        } else if (alloc.playedGames > 0) {
            played.add(roomNum);
        }
    }
    if (activeSession && !activeSession.allocationId?.startsWith("scheduled:")) {
        available.add(activeSession.roomNumber);
        roomCounts[activeSession.roomNumber] = Math.max(
            1,
            roomCounts[activeSession.roomNumber] ?? 0,
        );
    }
    return {
        allocatedRooms: Array.from(available),
        playedRooms: Array.from(played),
        roomCounts,
        activeSession,
    };
}

async function getScheduledTeamsForPlayer(phone: string | null) {
    if (!phone) return [];
    const cleanPhone = normalizePhone10(phone);
    if (!/^\d{10}$/.test(cleanPhone)) return [];

    const entries = await prisma.scheduledGameTeam.findMany({
        where: {
            captainPhone: cleanPhone,
            status: { notIn: ["Completed", "Left"] },
            scheduledGame: { status: { not: "Finished" } },
        },
        include: {
            scheduledGame: {
                select: {
                    id: true,
                    name: true,
                    room: true,
                    startsAt: true,
                    status: true,
                    organiser: {
                        select: { name: true },
                    },
                },
            },
            members: {
                select: { name: true, isCaptain: true },
                orderBy: { createdAt: "asc" },
            },
        },
        orderBy: {
            scheduledGame: { startsAt: "asc" },
        },
    });

    const nowMs = Date.now();
    const entryWindowMs = env.scheduledGameEntryWindowMinutes * 60 * 1000;
    const durationMs = env.scheduledGameDurationMinutes * 60 * 1000;

    return entries
        .filter((item) => {
            const endsMs = item.scheduledGame.startsAt.getTime() + durationMs;
            return nowMs <= endsMs;
        })
        .map((match) => {
            const roomMatch = /\d+/.exec(match.scheduledGame.room);
            const roomNumber = roomMatch ? Number.parseInt(roomMatch[0], 10) : 1;
            const startsAt = match.scheduledGame.startsAt;
            const entryClosesAt = new Date(startsAt.getTime() + entryWindowMs);
            const endsAt = new Date(startsAt.getTime() + durationMs);
            const entryClosed =
                nowMs > entryClosesAt.getTime() && match.status === "Scheduled";

            return {
                scheduledGameId: match.scheduledGame.id,
                scheduledGameTeamId: match.id,
                gameName: match.scheduledGame.name,
                organiserName: match.scheduledGame.organiser?.name || "Organiser",
                roomNumber,
                startsAt: startsAt.toISOString(),
                entryClosesAt: entryClosesAt.toISOString(),
                endsAt: endsAt.toISOString(),
                entryClosed,
                teamName: match.teamName,
                captainName: match.captainName,
                teammates: match.members
                    .filter((m) => !m.isCaptain)
                    .map((m) => m.name),
                teamStatus: match.status,
            };
        });
}

async function getScheduledTeamForPlayer(phone: string | null) {
    const teams = await getScheduledTeamsForPlayer(phone);
    return teams[0] ?? null;
}

// Step 1: User enters phone number (saved with phoneVerified = false)
router.post("/phone", async (req, res) => {
    const parsed = phoneSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid phone number",
        });
        return;
    }

    const phone = normalizePhone10(parsed.data.phone);
    if (!/^\d{10}$/.test(phone)) {
        res.status(400).json({
            success: false,
            message: "Phone number must be 10 digits",
        });
        return;
    }

    let user = await prisma.user.findUnique({
        where: { phone },
        select: PLAYER_SELECT,
    });

    if (!user) {
        const passwordHash = await bcrypt.hash(`${phone}-${Date.now()}`, 10);
        user = await prisma.user.create({
            data: {
                name: "Player",
                phone,
                passwordHash,
                role: "player",
                phoneVerified: false,
                profileCompleted: false,
            },
            select: PLAYER_SELECT,
        });
    }

    res.status(200).json({ success: true, user });
});

// Step 2: OTP verified -> mark phoneVerified = true and issue session cookie
router.post("/verify-otp", async (req, res) => {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid phone number",
        });
        return;
    }

    const phone = normalizePhone10(parsed.data.phone);
    if (!/^\d{10}$/.test(phone)) {
        res.status(400).json({
            success: false,
            message: "Phone number must be 10 digits",
        });
        return;
    }

    let user = await prisma.user.findUnique({
        where: { phone },
        select: PLAYER_SELECT,
    });

    if (!user) {
        const passwordHash = await bcrypt.hash(`${phone}-${Date.now()}`, 10);
        user = await prisma.user.create({
            data: {
                name: "Player",
                phone,
                passwordHash,
                role: "player",
                phoneVerified: true,
                profileCompleted: false,
            },
            select: PLAYER_SELECT,
        });
    } else if (!user.phoneVerified) {
        user = await prisma.user.update({
            where: { id: user.id },
            data: { phoneVerified: true },
            select: PLAYER_SELECT,
        });
    }

    const token = signAuthToken({ userId: user.id, role: user.role });
    setPlayerCookie(res, token);
    const [{ allocatedRooms, playedRooms, roomCounts, activeSession }, scheduledTeams] =
        await Promise.all([
            getRoomStatusForUser(user.id),
            getScheduledTeamsForPlayer(user.phone),
        ]);

    res.status(200).json({
        success: true,
        serverNow: new Date().toISOString(),
        user: {
            ...user,
            allocatedRooms,
            playedRooms,
            roomCounts,
            activeSession,
            scheduledTeam: scheduledTeams[0] ?? null,
            scheduledTeams,
        },
    });
});

// Step 3: Save Solo Player Profile (name, email, age, who, pin required)
router.post("/profile", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid profile data",
        });
        return;
    }

    const { name, nickname, email, who, age, pin } = parsed.data;
    const normalizedEmail = email.toLowerCase();
    const userId = req.authUser!.id;

    const emailOwner = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
    });
    if (emailOwner && emailOwner.id !== userId) {
        res.status(409).json({
            success: false,
            message: "This email is already registered with another account",
        });
        return;
    }

    const updated = await prisma.user.update({
        where: { id: userId },
        data: {
            name,
            nickname: nickname || null,
            email: normalizedEmail,
            who,
            age,
            pin,
            profileCompleted: true,
        },
        select: PLAYER_SELECT,
    });

    res.status(200).json({ success: true, user: updated });
});

// Step 4: Save Solo Player Avatar
router.post("/avatar", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = avatarSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Avatar is required",
        });
        return;
    }

    const updated = await prisma.user.update({
        where: { id: req.authUser!.id },
        data: { avatar: parsed.data.avatar },
        select: PLAYER_SELECT,
    });

    res.status(200).json({ success: true, user: updated });
});

// Public: Get current Razorpay price per Room configured by Admin
router.get("/room-prices", async (_req, res) => {
    const stored = await prisma.roomPrice.findMany();
    const prices: Record<string, number> = {
        "Room 1": 299,
        "Room 2": 299,
        "Room 3": 299,
        "Room 4": 299,
    };
    for (const row of stored) {
        prices[row.room] = row.price;
    }
    res.status(200).json({ success: true, prices });
});

// Step 5: Record Razorpay room purchase in allocated_games
router.post("/buy-room", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = buyRoomSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid payment data",
        });
        return;
    }

    const { roomId, paymentId } = parsed.data;
    const playerId = req.authUser!.id;
    const roomName = `Room ${roomId}`;

    const [adminUser, roomPriceRow] = await Promise.all([
        prisma.user.findFirst({
            where: { role: "admin", isActive: true },
            select: { id: true },
        }),
        prisma.roomPrice.findUnique({
            where: { room: roomName },
            select: { price: true },
        }),
    ]);

    if (!adminUser) {
        res.status(500).json({
            success: false,
            message: "System administrator account not found",
        });
        return;
    }

    const authoritativeAmount = roomPriceRow?.price ?? parsed.data.amount;

    const allocation = await prisma.allocatedGame.create({
        data: {
            organiserId: playerId,
            adminId: adminUser.id,
            room: roomName,
            totalGames: 1,
            assignedGames: 0,
            playedGames: 0,
            paidVia: "Razorpay",
            amount: authoritativeAmount,
            refNote: paymentId,
        },
    });

    const { allocatedRooms, playedRooms, roomCounts } =
        await getRoomStatusForUser(playerId);

    res.status(201).json({
        success: true,
        allocation,
        allocatedRooms,
        playedRooms,
        roomCounts,
    });
});

// Step 6: Enter room via Floor page -> mark allocated game as used (playedGames += 1) and create/resume SoloGameSession
router.post("/enter-room", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = enterRoomSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid room",
        });
        return;
    }

    const userId = req.authUser!.id;
    const { roomId } = parsed.data;
    const roomName = `Room ${roomId}`;

    try {
        const session = await prisma.$transaction(async (tx) => {
            const existing = await tx.soloGameSession.findFirst({
                where: { userId, roomNumber: roomId, status: "in_progress" },
                orderBy: { updatedAt: "desc" },
            });
            if (existing) {
                return existing;
            }

            const allocations = await tx.allocatedGame.findMany({
                where: { organiserId: userId, room: roomName },
                orderBy: { createdAt: "asc" },
            });
            const availableAlloc = allocations.find(
                (a) => a.playedGames < a.totalGames,
            );
            if (!availableAlloc) {
                throw new Error("NO_AVAILABLE_GAME");
            }

            await tx.allocatedGame.update({
                where: { id: availableAlloc.id },
                data: { playedGames: { increment: 1 } },
            });

            return tx.soloGameSession.create({
                data: {
                    userId,
                    allocationId: availableAlloc.id,
                    roomNumber: roomId,
                    currentRound: 1,
                    currentScreen: "tradersLog",
                    status: "in_progress",
                    gameState: {},
                },
            });
        });

        const { allocatedRooms, playedRooms, roomCounts, activeSession } =
            await getRoomStatusForUser(userId);
        res.status(200).json({
            success: true,
            session,
            allocatedRooms,
            playedRooms,
            roomCounts,
            activeSession,
        });
    } catch (err) {
        if (err instanceof Error && err.message === "NO_AVAILABLE_GAME") {
            res.status(403).json({
                success: false,
                message: "No available game for this room. Please buy a game first.",
            });
            return;
        }
        throw err;
    }
});

// Step 7: Sync current round/floor, screen, and progress to DB so player resumes at exact point
router.post("/session", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = syncSessionSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid session data",
        });
        return;
    }

    const userId = req.authUser!.id;
    const { roomNumber, currentRound, currentScreen, status, gameState } =
        parsed.data;

    const existing = await prisma.soloGameSession.findFirst({
        where: { userId, roomNumber, status: "in_progress" },
        orderBy: { updatedAt: "desc" },
    });

    if (!existing) {
        res.status(404).json({
            success: false,
            message: "No active game session found",
        });
        return;
    }

    const updated = await prisma.soloGameSession.update({
        where: { id: existing.id },
        data: {
            currentRound,
            currentScreen,
            status: status ?? existing.status,
            ...(status === "completed" || status === "left" ? { used: true } : {}),
            ...(gameState !== undefined ? { gameState: gameState as object } : {}),
        },
    });

    if (
        (status === "completed" || status === "left") &&
        existing.allocationId?.startsWith("scheduled:")
    ) {
        const teamId = existing.allocationId.slice("scheduled:".length);
        if (teamId) {
            await prisma.scheduledGameTeam.updateMany({
                where: { id: teamId },
                data: { status: status === "left" ? "Left" : "Completed" },
            });
        }
    }

    const { allocatedRooms, playedRooms, roomCounts, activeSession } =
        await getRoomStatusForUser(userId);
    res.status(200).json({
        success: true,
        session: updated,
        allocatedRooms,
        playedRooms,
        roomCounts,
        activeSession,
    });
});

// Enter a scheduled team game once start time is reached
router.post("/enter-scheduled-game", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
        scheduledGameTeamId: z.string().trim().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: "scheduledGameTeamId is required",
        });
        return;
    }

    const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { id: true, phone: true },
    });
    if (!user?.phone) {
        res.status(403).json({ success: false, message: "Phone not verified" });
        return;
    }

    const team = await prisma.scheduledGameTeam.findUnique({
        where: { id: parsed.data.scheduledGameTeamId },
        include: { scheduledGame: true },
    });
    if (!team || team.captainPhone !== normalizePhone10(user.phone)) {
        res.status(404).json({
            success: false,
            message: "Scheduled team not found for this captain",
        });
        return;
    }

    const nowMs = Date.now();
    const startsMs = team.scheduledGame.startsAt.getTime();
    const closesMs = startsMs + env.scheduledGameEntryWindowMinutes * 60 * 1000;
    const endsMs = startsMs + env.scheduledGameDurationMinutes * 60 * 1000;
    if (nowMs < startsMs) {
        res.status(403).json({
            success: false,
            message: "Game has not started yet",
        });
        return;
    }
    if (team.scheduledGame.status === "Finished" || nowMs > endsMs) {
        res.status(403).json({
            success: false,
            message: "This game has already ended",
        });
        return;
    }
    if (team.status === "Scheduled" && nowMs > closesMs) {
        res.status(403).json({
            success: false,
            message: `Entry closed ${env.scheduledGameEntryWindowMinutes} minutes after the start`,
        });
        return;
    }

    const roomMatch = /\d+/.exec(team.scheduledGame.room);
    const roomNumber = roomMatch ? Number.parseInt(roomMatch[0], 10) : 1;

    const session = await prisma.$transaction(async (tx) => {
        await tx.scheduledGameTeam.update({
            where: { id: team.id },
            data: { status: "Playing" },
        });
        if (team.scheduledGame.status === "Scheduled") {
            await tx.scheduledGame.update({
                where: { id: team.scheduledGame.id },
                data: { status: "Live" },
            });
        }

        const existing = await tx.soloGameSession.findFirst({
            where: { userId: user.id, roomNumber, status: "in_progress" },
            orderBy: { updatedAt: "desc" },
        });
        if (existing) return existing;

        return tx.soloGameSession.create({
            data: {
                userId: user.id,
                allocationId: `scheduled:${team.id}`,
                roomNumber,
                currentRound: 1,
                currentScreen: "landing",
                status: "in_progress",
                gameState: {},
            },
        });
    });

    const [{ allocatedRooms, playedRooms, roomCounts, activeSession }, scheduledTeams] =
        await Promise.all([
            getRoomStatusForUser(user.id),
            getScheduledTeamsForPlayer(user.phone),
        ]);

    res.status(200).json({
        success: true,
        serverNow: new Date().toISOString(),
        session,
        allocatedRooms,
        playedRooms,
        roomCounts,
        activeSession,
        scheduledTeam: scheduledTeams[0] ?? null,
        scheduledTeams,
    });
});

// Prepare/get a scheduled team session when clicking Enter on /rooms (even before startsAt)
router.post("/prepare-scheduled-session", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
        scheduledGameTeamId: z.string().trim().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: "scheduledGameTeamId is required",
        });
        return;
    }

    const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: { id: true, phone: true },
    });
    if (!user?.phone) {
        res.status(403).json({ success: false, message: "Phone not verified" });
        return;
    }

    const team = await prisma.scheduledGameTeam.findUnique({
        where: { id: parsed.data.scheduledGameTeamId },
        include: { scheduledGame: true },
    });
    if (!team || team.captainPhone !== normalizePhone10(user.phone)) {
        res.status(404).json({
            success: false,
            message: "Scheduled team not found for this captain",
        });
        return;
    }

    const nowMs = Date.now();
    const startsMs = team.scheduledGame.startsAt.getTime();
    const closesMs = startsMs + env.scheduledGameEntryWindowMinutes * 60 * 1000;
    const endsMs = startsMs + env.scheduledGameDurationMinutes * 60 * 1000;
    if (team.scheduledGame.status === "Finished" || team.status === "Completed" || nowMs > endsMs) {
        res.status(403).json({
            success: false,
            message: "This game has already ended",
        });
        return;
    }
    if (team.status === "Scheduled" && nowMs > closesMs) {
        res.status(403).json({
            success: false,
            message: `Entry closed ${env.scheduledGameEntryWindowMinutes} minutes after the start`,
        });
        return;
    }

    const roomMatch = /\d+/.exec(team.scheduledGame.room);
    const roomNumber = roomMatch ? Number.parseInt(roomMatch[0], 10) : 1;
    const allocationKey = `scheduled:${team.id}`;

    let session = await prisma.soloGameSession.findFirst({
        where: { userId: user.id, allocationId: allocationKey, status: "in_progress", used: false },
        orderBy: { updatedAt: "desc" },
    });
    if (!session) {
        session = await prisma.soloGameSession.create({
            data: {
                userId: user.id,
                allocationId: allocationKey,
                roomNumber,
                currentRound: 1,
                currentScreen: "landing",
                status: "in_progress",
                used: false,
                gameState: {},
            },
        });
    }

    const [{ allocatedRooms, playedRooms, roomCounts, activeSession }, scheduledTeams] =
        await Promise.all([
            getRoomStatusForUser(user.id),
            getScheduledTeamsForPlayer(user.phone),
        ]);

    res.status(200).json({
        success: true,
        serverNow: new Date().toISOString(),
        session,
        allocatedRooms,
        playedRooms,
        roomCounts,
        activeSession,
        scheduledTeam: scheduledTeams[0] ?? null,
        scheduledTeams,
    });
});

// Check whether a session is still unused and valid before entering /floor
router.get("/session/:sessionId", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const rawId = req.params.sessionId;
    const sessionId = (Array.isArray(rawId) ? rawId[0] : rawId)?.trim();
    if (!sessionId) {
        res.status(400).json({
            success: false,
            valid: false,
            used: true,
            message: "Session ID is required",
        });
        return;
    }
    const userId = req.authUser!.id;
    await expireFinishedScheduledSessionsForUser(userId);

    const session = await prisma.soloGameSession.findFirst({
        where: { id: sessionId, userId },
        select: {
            id: true,
            allocationId: true,
            roomNumber: true,
            currentRound: true,
            currentScreen: true,
            status: true,
            used: true,
            gameState: true,
        },
    });

    if (!session) {
        res.status(404).json({
            success: false,
            valid: false,
            used: true,
            message: "Game session not found",
        });
        return;
    }

    const isUsed = session.used || session.status === "completed";
    const isTeamSession = Boolean(session.allocationId?.startsWith("scheduled:"));
    res.status(200).json({
        success: true,
        serverNow: new Date().toISOString(),
        valid: !isUsed,
        used: isUsed,
        isTeamSession,
        session,
    });
});

// Logout player (clears player cookie)
router.post("/logout", (_req, res) => {
    res.clearCookie(PLAYER_AUTH_COOKIE_NAME, { path: "/" });
    res.status(200).json({ success: true });
});

// Get current player session/profile
router.get("/me", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const user = await prisma.user.findUnique({
        where: { id: req.authUser!.id },
        select: PLAYER_SELECT,
    });

    if (!user) {
        res.status(404).json({ success: false, message: "Player not found" });
        return;
    }

    const [{ allocatedRooms, playedRooms, roomCounts, activeSession }, scheduledTeams] =
        await Promise.all([
            getRoomStatusForUser(user.id),
            getScheduledTeamsForPlayer(user.phone),
        ]);
    res.status(200).json({
        success: true,
        serverNow: new Date().toISOString(),
        user: {
            ...user,
            allocatedRooms,
            playedRooms,
            roomCounts,
            activeSession,
            scheduledTeam: scheduledTeams[0] ?? null,
            scheduledTeams,
        },
    });
});

export default router;
