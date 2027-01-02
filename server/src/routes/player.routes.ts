import { Router, type Response } from "express";
import crypto from "node:crypto";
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

async function generateUniqueCertificateId(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
        const part1 = crypto.randomBytes(2).toString("hex").toUpperCase();
        const part2 = crypto.randomBytes(2).toString("hex").toUpperCase();
        const candidate = `TFM-${part1}-${part2}`;
        const exists = await prisma.soloGameSession.findFirst({
            where: { certificateId: candidate },
            select: { id: true },
        });
        if (!exists) return candidate;
    }
    return `TFM-${Date.now().toString(36).toUpperCase()}`;
}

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

async function expireFinishedSoloSessionsForUser(userId: string): Promise<void> {
    const durationMs = env.scheduledGameDurationMinutes * 60 * 1000;
    const cutoff = new Date(Date.now() - durationMs);
    await prisma.soloGameSession.updateMany({
        where: {
            userId,
            status: "in_progress",
            OR: [
                { allocationId: null },
                { NOT: { allocationId: { startsWith: "scheduled:" } } },
            ],
            createdAt: { lt: cutoff },
        },
        data: { status: "expired", used: true },
    });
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
    await Promise.all([
        expireFinishedScheduledSessionsForUser(userId),
        expireFinishedSoloSessionsForUser(userId),
    ]);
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

    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    await prisma.otpRecord.create({
        data: {
            phone,
            code: otpCode,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
    });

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

    await prisma.otpRecord.updateMany({
        where: { phone, verified: false },
        data: { verified: true },
    });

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

    await expireFinishedSoloSessionsForUser(userId);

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

    await expireFinishedSoloSessionsForUser(userId);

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

    const isCompleting = status === "completed";
    const certificateId =
        existing.certificateId ??
        (isCompleting ? await generateUniqueCertificateId() : undefined);
    const certificateIssuedAt =
        existing.certificateIssuedAt ?? (isCompleting ? new Date() : undefined);

    let sanitizedGameState = gameState;
    if (gameState && typeof gameState === "object") {
        const gsObj = { ...(gameState as Record<string, unknown>) };
        if (gsObj.scores && typeof gsObj.scores === "object") {
            const scoresObj = { ...(gsObj.scores as Record<string, unknown>) };
            if (typeof scoresObj.totalReading === "number" && Number.isFinite(scoresObj.totalReading)) {
                scoresObj.totalReading = Math.max(0, scoresObj.totalReading);
            }
            gsObj.scores = scoresObj;
        }
        sanitizedGameState = gsObj;
    }

    const updated = await prisma.soloGameSession.update({
        where: { id: existing.id },
        data: {
            currentRound,
            currentScreen,
            status: status ?? existing.status,
            ...(status === "completed" || status === "left" ? { used: true } : {}),
            ...(certificateId ? { certificateId } : {}),
            ...(certificateIssuedAt ? { certificateIssuedAt } : {}),
            ...(sanitizedGameState !== undefined ? { gameState: sanitizedGameState as object } : {}),
        },
    });

    if (sanitizedGameState && typeof sanitizedGameState === "object") {
        const incomingHistory = (sanitizedGameState as Record<string, unknown>).roundHistory;
        if (incomingHistory && typeof incomingHistory === "object" && !Array.isArray(incomingHistory)) {
            const historyMap = incomingHistory as Record<string, unknown>;
            const existingColsRows = await prisma.$queryRaw<Array<{
                round1Data: unknown;
                round2Data: unknown;
                round3Data: unknown;
                wildcardData: unknown;
                round4Data: unknown;
                round5Data: unknown;
            }>>`
                SELECT "round1Data", "round2Data", "round3Data", "wildcardData", "round4Data", "round5Data"
                FROM "solo_game_sessions"
                WHERE id = ${existing.id}
            `;
            const existingCols = existingColsRows[0] ?? {
                round1Data: null,
                round2Data: null,
                round3Data: null,
                wildcardData: null,
                round4Data: null,
                round5Data: null,
            };

            const isLocked = (val: unknown): boolean =>
                Boolean(val && typeof val === "object" && (val as Record<string, unknown>).confirmed === true);

            const writeRoundCol = async (colName: string, existingVal: unknown, incomingVal: unknown) => {
                if (!incomingVal || typeof incomingVal !== "object") return;
                if (isLocked(existingVal)) return; // Immutable once confirmed
                const jsonStr = JSON.stringify(incomingVal);
                await prisma.$executeRawUnsafe(
                    `UPDATE "solo_game_sessions" SET "${colName}" = $1::jsonb WHERE id = $2`,
                    jsonStr,
                    existing.id,
                );
            };

            await Promise.all([
                writeRoundCol("round1Data", existingCols.round1Data, historyMap["1"]),
                writeRoundCol("round2Data", existingCols.round2Data, historyMap["2"]),
                writeRoundCol("round3Data", existingCols.round3Data, historyMap["3"]),
                writeRoundCol("wildcardData", existingCols.wildcardData, historyMap["wildcard"]),
                writeRoundCol("round4Data", existingCols.round4Data, historyMap["4"]),
                writeRoundCol("round5Data", existingCols.round5Data, historyMap["5"]),
            ]);
        }
    }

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
    await Promise.all([
        expireFinishedScheduledSessionsForUser(userId),
        expireFinishedSoloSessionsForUser(userId),
    ]);

    const existingSession = await prisma.soloGameSession.findFirst({
        where: { id: sessionId, userId },
        select: {
            id: true,
            allocationId: true,
            roomNumber: true,
            currentRound: true,
            currentScreen: true,
            status: true,
            used: true,
            certificateId: true,
            certificateIssuedAt: true,
            updatedAt: true,
            gameState: true,
            user: {
                select: {
                    name: true,
                    avatar: true,
                },
            },
        },
    });

    if (!existingSession) {
        res.status(404).json({
            success: false,
            valid: false,
            used: true,
            message: "Game session not found",
        });
        return;
    }

    let session = existingSession;
    if (session.status === "completed" && (!session.certificateId || !session.certificateIssuedAt)) {
        const nextCertId = session.certificateId ?? (await generateUniqueCertificateId());
        const nextIssuedAt = session.certificateIssuedAt ?? session.updatedAt ?? new Date();
        session = await prisma.soloGameSession.update({
            where: { id: session.id },
            data: {
                certificateId: nextCertId,
                certificateIssuedAt: nextIssuedAt,
            },
            select: {
                id: true,
                allocationId: true,
                roomNumber: true,
                currentRound: true,
                currentScreen: true,
                status: true,
                used: true,
                certificateId: true,
                certificateIssuedAt: true,
                updatedAt: true,
                gameState: true,
                user: {
                    select: {
                        name: true,
                        avatar: true,
                    },
                },
            },
        });
    }

    const isUsed =
        session.used ||
        session.status === "completed" ||
        session.status === "expired";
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

const INITIAL_FUNDS = 10_000_000;
const MAX_READING_SCORE = 81;

function computeSessionMetrics(gameState: unknown): {
    readingPercentage: number;
    moneyGainPercentage: number;
    satOutNoiseCount: number;
} {
    const gs =
        gameState && typeof gameState === "object"
            ? (gameState as Record<string, unknown>)
            : {};
    const scores =
        gs.scores && typeof gs.scores === "object"
            ? (gs.scores as Record<string, unknown>)
            : {};
    const totalReading = Math.max(0, Number(scores.totalReading ?? 0));
    const readingPercentage = Number.isFinite(totalReading)
        ? Math.min(100, Math.max(0, Math.round((totalReading / MAX_READING_SCORE) * 100)))
        : 0;

    const rawCash = gs.cash;
    const cash =
        typeof rawCash === "number" && Number.isFinite(rawCash)
            ? rawCash
            : INITIAL_FUNDS;
    const roundHoldings =
        gs.roundHoldings && typeof gs.roundHoldings === "object"
            ? (gs.roundHoldings as Record<string, unknown>)
            : {};
    const sectorPrices =
        gs.sectorPrices && typeof gs.sectorPrices === "object"
            ? (gs.sectorPrices as Record<string, unknown>)
            : {};

    let holdingsValue = 0;
    for (const [sectorId, rawHolding] of Object.entries(roundHoldings)) {
        if (!rawHolding || typeof rawHolding !== "object") continue;
        const units = Number((rawHolding as Record<string, unknown>).units ?? 0);
        const price = Number(sectorPrices[sectorId] ?? 0);
        if (Number.isFinite(units) && Number.isFinite(price)) {
            holdingsValue += units * price;
        }
    }

    const finalValue = cash + holdingsValue;
    const moneyGainPercentage = Number(
        (((finalValue - INITIAL_FUNDS) / INITIAL_FUNDS) * 100).toFixed(1),
    );
    const sittingOut =
        gs.sittingOut && typeof gs.sittingOut === "object"
            ? (gs.sittingOut as Record<string, unknown>)
            : {};
    let satOutNoiseCount = 0;
    if (sittingOut.N8 || sittingOut.N008) satOutNoiseCount += 1;
    if (sittingOut.N15 || sittingOut.N015) satOutNoiseCount += 1;

    return { readingPercentage, moneyGainPercentage, satOutNoiseCount };
}

// Get team report summary for the authenticated player's team session (or a specific sessionId from URL)
router.get(
    "/team-report",
    (req, res, next) => {
        const hasSessionParam =
            (typeof req.query.sessionId === "string" &&
                req.query.sessionId.trim().length > 0) ||
            (typeof req.query.session === "string" &&
                req.query.session.trim().length > 0);
        if (hasSessionParam) {
            next();
            return;
        }
        requirePlayerAuth(req as AuthenticatedRequest, res, next);
    },
    async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser?.id;
    const rawTeamId = typeof req.query.scheduledGameTeamId === "string"
        ? req.query.scheduledGameTeamId.trim()
        : "";
    const rawSessionId =
        (typeof req.query.sessionId === "string"
            ? req.query.sessionId.trim()
            : "") ||
        (typeof req.query.session === "string"
            ? req.query.session.trim()
            : "");

    let scheduledGameTeamId = rawTeamId;

    if (!scheduledGameTeamId && rawSessionId) {
        const session = await prisma.soloGameSession.findUnique({
            where: { id: rawSessionId },
            select: { allocationId: true },
        });
        if (session?.allocationId?.startsWith("scheduled:")) {
            scheduledGameTeamId = session.allocationId.slice("scheduled:".length);
        }
    }

    if (!scheduledGameTeamId && userId) {
        const latestSession = await prisma.soloGameSession.findFirst({
            where: { userId, allocationId: { startsWith: "scheduled:" } },
            orderBy: { updatedAt: "desc" },
            select: { allocationId: true },
        });
        if (latestSession?.allocationId?.startsWith("scheduled:")) {
            scheduledGameTeamId = latestSession.allocationId.slice("scheduled:".length);
        }
    }

    if (!scheduledGameTeamId && userId) {
        const membership = await prisma.scheduledGameTeamMember.findFirst({
            where: { userId },
            orderBy: { createdAt: "desc" },
            select: { scheduledGameTeamId: true },
        });
        if (membership?.scheduledGameTeamId) {
            scheduledGameTeamId = membership.scheduledGameTeamId;
        }
    }

    if (!scheduledGameTeamId) {
        res.status(404).json({ success: false, message: "Team session not found" });
        return;
    }

    const team = await prisma.scheduledGameTeam.findUnique({
        where: { id: scheduledGameTeamId },
        include: {
            scheduledGame: {
                include: {
                    teams: {
                        select: { id: true, teamName: true, status: true },
                    },
                },
            },
        },
    });

    if (!team) {
        res.status(404).json({ success: false, message: "Scheduled team not found" });
        return;
    }

    const allTeams = team.scheduledGame.teams;
    const allocationIds = allTeams.map((t) => `scheduled:${t.id}`);
    const sessions =
        allocationIds.length > 0
            ? await prisma.soloGameSession.findMany({
                  where: { allocationId: { in: allocationIds } },
                  orderBy: { updatedAt: "desc" },
                  select: { id: true, allocationId: true, status: true, gameState: true },
              })
            : [];

    const sessionByTeamId = new Map<string, (typeof sessions)[number]>();
    for (const s of sessions) {
        const tid = s.allocationId?.slice("scheduled:".length);
        if (tid && !sessionByTeamId.has(tid)) {
            sessionByTeamId.set(tid, s);
        }
    }

    const completedTeamStats = allTeams
        .map((t) => {
            const sess = sessionByTeamId.get(t.id);
            const hasJoinedAndCompleted =
                Boolean(sess && sess.status === "completed") ||
                t.status === "Completed";
            if (!hasJoinedAndCompleted || !sess) return null;
            const metrics = computeSessionMetrics(sess.gameState);
            return {
                teamId: t.id,
                teamName: t.teamName,
                readingPercentage: metrics.readingPercentage,
                moneyGainPercentage: metrics.moneyGainPercentage,
                satOutNoiseCount: metrics.satOutNoiseCount,
            };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

    const sortedByRead = [...completedTeamStats].sort(
        (a, b) => b.readingPercentage - a.readingPercentage,
    );
    const sortedByMoney = [...completedTeamStats].sort(
        (a, b) => b.moneyGainPercentage - a.moneyGainPercentage,
    );

    const bestRead = sortedByRead[0] ?? null;
    const bestMoney = sortedByMoney[0] ?? null;
    const hasMoreThanSixMoney = sortedByMoney.length > 6;
    const lastMoneyEntry = hasMoreThanSixMoney
        ? sortedByMoney[sortedByMoney.length - 1]!
        : null;

    const currentTeamSession = sessionByTeamId.get(team.id) ?? null;
    const completedCount = completedTeamStats.length;
    const totalTeamsCount = allTeams.length;
    const averageRead =
        completedCount > 0
            ? Math.round(
                  completedTeamStats.reduce(
                      (sum, t) => sum + t.readingPercentage,
                      0,
                  ) / completedCount,
              )
            : 0;
    const averageReturn =
        completedCount > 0
            ? Number(
                  (
                      completedTeamStats.reduce(
                          (sum, t) => sum + t.moneyGainPercentage,
                          0,
                      ) / completedCount
                  ).toFixed(1),
              )
            : 0;
    const satOutCount = completedTeamStats.reduce(
        (sum, t) => sum + t.satOutNoiseCount,
        0,
    );
    const satOutTotal = totalTeamsCount * 2;
    const roomMatch = /\d+/.exec(team.scheduledGame.room);
    const roomNumber = roomMatch ? Number(roomMatch[0]) : 1;

    res.status(200).json({
        success: true,
        report: {
            scheduledGameId: team.scheduledGameId,
            scheduledGameTeamId: team.id,
            soloReportToken: currentTeamSession?.id ?? null,
            teamName: team.teamName,
            roomNumber,
            rounds: 5,
            totalTeams: allTeams.length,
            bestMarketRead: bestRead
                ? {
                      teamName: bestRead.teamName,
                      readingPercentage: bestRead.readingPercentage,
                  }
                : null,
            moneyChampion: bestMoney
                ? {
                      teamName: bestMoney.teamName,
                      moneyGainPercentage: bestMoney.moneyGainPercentage,
                  }
                : null,
            topByRead: sortedByRead.slice(0, 5).map((item, idx) => ({
                rank: idx + 1,
                teamId: item.teamId,
                teamName: item.teamName,
                readingPercentage: item.readingPercentage,
                isCurrentTeam: item.teamId === team.id,
            })),
            topByMoney: (hasMoreThanSixMoney
                ? sortedByMoney.slice(0, 5)
                : sortedByMoney
            ).map((item, idx) => ({
                rank: idx + 1,
                teamId: item.teamId,
                teamName: item.teamName,
                moneyGainPercentage: item.moneyGainPercentage,
                isCurrentTeam: item.teamId === team.id,
            })),
            lastByMoney: lastMoneyEntry
                ? {
                      rank: sortedByMoney.length,
                      teamId: lastMoneyEntry.teamId,
                      teamName: lastMoneyEntry.teamName,
                      moneyGainPercentage: lastMoneyEntry.moneyGainPercentage,
                      isCurrentTeam: lastMoneyEntry.teamId === team.id,
                  }
                : null,
            completedTeams: completedTeamStats.map((item) => ({
                teamId: item.teamId,
                teamName: item.teamName,
                readingPercentage: item.readingPercentage,
                moneyGainPercentage: item.moneyGainPercentage,
                readTier: (item.readingPercentage >= 65
                    ? 0
                    : item.readingPercentage >= 35
                      ? 1
                      : 2) as 0 | 1 | 2,
                moneyTier: (item.moneyGainPercentage <= -3
                    ? 0
                    : item.moneyGainPercentage >= 3
                      ? 2
                      : 1) as 0 | 1 | 2,
                isCurrentTeam: item.teamId === team.id,
            })),
            roomRecap: {
                completedTeamsCount: completedCount,
                averageRead,
                averageReturn,
                satOutCount,
                satOutTotal,
            },
        },
    });
});

// Verify a solo-report token for a team session before allowing /solo-report?token=...
router.get("/solo-report-session", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const token = typeof req.query.token === "string" ? req.query.token.trim() : "";
    if (!token) {
        res.status(400).json({ success: false, valid: false, message: "Token is required" });
        return;
    }

    const userId = req.authUser!.id;
    const session = await prisma.soloGameSession.findFirst({
        where: { id: token, userId },
        select: { id: true, roomNumber: true, allocationId: true, gameState: true },
    });

    if (!session) {
        res.status(404).json({ success: false, valid: false, message: "Invalid report token" });
        return;
    }

    res.status(200).json({
        success: true,
        valid: true,
        roomNumber: session.roomNumber,
    });
});

interface GameSkinRow {
    id: string;
    gameSkin: string | null;
}

// Get taken and current team game skins for a scheduled game
router.get("/game-skin", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const scheduledGameTeamId =
        typeof req.query.scheduledGameTeamId === "string"
            ? req.query.scheduledGameTeamId.trim()
            : "";
    if (!scheduledGameTeamId) {
        res.status(400).json({ success: false, message: "scheduledGameTeamId is required" });
        return;
    }

    const team = await prisma.scheduledGameTeam.findUnique({
        where: { id: scheduledGameTeamId },
        select: { id: true, scheduledGameId: true },
    });

    if (!team) {
        res.status(404).json({ success: false, message: "Scheduled team not found" });
        return;
    }

    const rows = await prisma.$queryRaw<GameSkinRow[]>`
        SELECT id, "gameSkin"
        FROM "scheduled_game_teams"
        WHERE "scheduledGameId" = ${team.scheduledGameId}
    `;

    const myRow = rows.find((r) => r.id === team.id);
    const takenSkins = rows
        .filter((r) => r.id !== team.id && Boolean(r.gameSkin))
        .map((r) => r.gameSkin as string);

    res.status(200).json({
        success: true,
        mySkin: myRow?.gameSkin ?? null,
        takenSkins,
    });
});

// Claim a game skin for a scheduled team (checks DB uniqueness across all teams in the game)
router.post("/game-skin", requirePlayerAuth, async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
        scheduledGameTeamId: z.string().trim().min(1),
        gameSkin: z.string().trim().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid game skin request",
        });
        return;
    }

    const { scheduledGameTeamId, gameSkin } = parsed.data;

    try {
        const result = await prisma.$transaction(async (tx) => {
            const team = await tx.scheduledGameTeam.findUnique({
                where: { id: scheduledGameTeamId },
                select: { id: true, scheduledGameId: true },
            });

            if (!team) {
                return { kind: "not_found" as const };
            }

            const rows = await tx.$queryRaw<GameSkinRow[]>`
                SELECT id, "gameSkin"
                FROM "scheduled_game_teams"
                WHERE "scheduledGameId" = ${team.scheduledGameId}
                FOR UPDATE
            `;

            const conflict = rows.find((r) => r.id !== team.id && r.gameSkin === gameSkin);
            const myCurrent = rows.find((r) => r.id === team.id)?.gameSkin ?? null;
            const takenSkins = rows
                .filter((r) => r.id !== team.id && Boolean(r.gameSkin))
                .map((r) => r.gameSkin as string);

            if (conflict) {
                return {
                    kind: "taken" as const,
                    mySkin: myCurrent,
                    takenSkins,
                };
            }

            await tx.$executeRaw`
                UPDATE "scheduled_game_teams"
                SET "gameSkin" = ${gameSkin}
                WHERE id = ${team.id}
            `;

            return {
                kind: "ok" as const,
                mySkin: gameSkin,
                takenSkins,
            };
        });

        if (result.kind === "not_found") {
            res.status(404).json({ success: false, message: "Scheduled team not found" });
            return;
        }

        if (result.kind === "taken") {
            res.status(409).json({
                success: false,
                code: "SKIN_TAKEN",
                message: "This game skin is already taken by another team.",
                mySkin: result.mySkin,
                takenSkins: result.takenSkins,
            });
            return;
        }

        res.status(200).json({
            success: true,
            mySkin: result.mySkin,
            takenSkins: result.takenSkins,
        });
    } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("unique") || msg.includes("23505")) {
            res.status(409).json({
                success: false,
                code: "SKIN_TAKEN",
                message: "This game skin is already taken by another team.",
            });
            return;
        }
        throw err;
    }
});

export default router;
