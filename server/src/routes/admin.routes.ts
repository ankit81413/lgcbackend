import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import {
    type AuthenticatedRequest,
    requireAdmin,
    requireAuth,
} from "../middleware/auth.js";

const router = Router();

router.use(requireAuth, requireAdmin);

const giveGamesSchema = z
    .object({
        kind: z.enum(["Organiser", "Solo player"]),
        organiserId: z.string().trim().optional(),
        name: z.string().trim().optional(),
        phone: z.string().trim().optional(),
        email: z
            .string()
            .trim()
            .email("Valid email is required")
            .optional()
            .or(z.literal("")),
        room: z.string().trim().min(1).default("Room 1"),
        games: z.number().int().min(1),
        paidVia: z.enum(["Paid to me", "Pending", "Free"]),
        freeReason: z.string().trim().optional(),
        amount: z.number().int().min(0).optional().nullable(),
        refNote: z.string().trim().optional(),
    })
    .superRefine((data, ctx) => {
        if (data.kind === "Organiser") {
            if (!data.organiserId && (!data.phone || data.phone.length < 6)) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["organiserId"],
                    message: "Please select an organiser",
                });
            }
        } else {
            if (!data.name || data.name.length === 0) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["name"],
                    message: "Name is required",
                });
            }
            if (!data.phone || data.phone.length < 6) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["phone"],
                    message: "Phone is required",
                });
            }
        }

        if (data.paidVia === "Free") {
            const reason = (data.freeReason ?? "").trim();
            if (reason.length < 3) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["freeReason"],
                    message: "Free reason must be at least 3 characters",
                });
            }
        }
    });

router.get("/organisers", async (_req, res) => {
    const organisers = await prisma.user.findMany({
        where: { role: { in: ["organiser", "admin"] }, isActive: true },
        select: {
            id: true,
            name: true,
            phone: true,
            email: true,
        },
        orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ success: true, organisers });
});

router.get("/summary", async (_req, res) => {
    const [organisersCount, soloPlayersCount, allocations] =
        await Promise.all([
            prisma.user.count({ where: { role: "organiser" } }),
            prisma.user.count({ where: { role: "player" } }),
            prisma.allocatedGame.findMany({
                where: {
                    totalGames: { gt: 0 },
                },
                include: {
                    organiser: {
                        select: {
                            id: true,
                            name: true,
                            phone: true,
                            role: true,
                        },
                    },
                },
                orderBy: { updatedAt: "desc" },
            }),
        ]);

    let gamesOut = 0;
    let gamesPlayed = 0;

    interface SummaryEntry {
        id: string;
        userId: string;
        allocationId: string | null;
        name: string;
        type: string;
        phone: string;
        room: string;
        games: number;
        played: number;
        paidVia: string;
        amount: number | null;
        refNote: string | null;
        actionLabel: string;
        latestUpdatedAt: number;
    }

    const grouped = new Map<string, SummaryEntry>();

    for (const game of allocations) {
        gamesOut += game.totalGames;
        gamesPlayed += game.playedGames;

        const key = `${game.organiserId}::${game.room}`;
        const existing = grouped.get(key);
        const updatedMs = game.updatedAt.getTime();

        if (!existing) {
            grouped.set(key, {
                id: key,
                userId: game.organiserId,
                allocationId: game.id,
                name: game.organiser.name,
                type:
                    game.organiser.role === "admin"
                        ? "Organiser (you)"
                        : game.organiser.role === "organiser"
                          ? "Organiser"
                          : "Solo",
                phone: game.organiser.phone ?? "—",
                room: game.room,
                games: game.totalGames,
                played: game.playedGames,
                paidVia: game.paidVia,
                amount: game.amount,
                refNote: game.refNote ?? game.freeReason,
                actionLabel:
                    game.organiser.role === "organiser" ||
                    game.organiser.role === "admin"
                        ? "Teams →"
                        : game.playedGames > 0
                          ? "Result →"
                          : "Remove",
                latestUpdatedAt: updatedMs,
            });
        } else {
            existing.games += game.totalGames;
            existing.played += game.playedGames;
            if (updatedMs > existing.latestUpdatedAt) {
                existing.latestUpdatedAt = updatedMs;
                existing.allocationId = game.id;
                existing.paidVia = game.paidVia;
                existing.amount = game.amount;
                existing.refNote = game.refNote ?? game.freeReason;
            }
            if (existing.type === "Solo") {
                existing.actionLabel =
                    existing.played > 0 ? "Result →" : "Remove";
            }
        }
    }

    const entries = Array.from(grouped.values())
        .sort((a, b) => b.latestUpdatedAt - a.latestUpdatedAt)
        .map(({ latestUpdatedAt: _latestUpdatedAt, ...rest }) => rest);

    res.status(200).json({
        success: true,
        metrics: {
            organisers: organisersCount,
            soloPlayers: soloPlayersCount,
            gamesOut,
            gamesPlayed,
        },
        entries,
    });
});

router.post("/give-games", async (req: AuthenticatedRequest, res) => {
    const parsed = giveGamesSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid input",
        });
        return;
    }

    const {
        kind,
        organiserId,
        name,
        phone,
        email,
        room,
        games,
        paidVia,
        freeReason,
        amount,
        refNote,
    } = parsed.data;
    const role = kind === "Organiser" ? "organiser" : "player";
    const normalizedEmail =
        email && email.length > 0 ? email.toLowerCase() : null;

    let user = null;
    if (kind === "Organiser" && organiserId) {
        user = await prisma.user.findUnique({ where: { id: organiserId } });
        if (!user || (user.role !== "organiser" && user.role !== "admin")) {
            res.status(404).json({
                success: false,
                message: "Selected organiser not found",
            });
            return;
        }
    } else if (phone) {
        const digitsOnly = phone.replace(/\D/g, "");
        const normalizedPhone =
            digitsOnly.length > 10 ? digitsOnly.slice(-10) : digitsOnly;
        user = await prisma.user.findUnique({
            where: { phone: normalizedPhone },
        });
        if (user && user.name === "Player" && name && name.trim().length >= 2) {
            user = await prisma.user.update({
                where: { id: user.id },
                data: { name: name.trim() },
            });
        }
        if (!user) {
            if (normalizedEmail) {
                const emailOwner = await prisma.user.findUnique({
                    where: { email: normalizedEmail },
                });
                if (emailOwner) {
                    res.status(409).json({
                        success: false,
                        message: "An account with this email already exists",
                    });
                    return;
                }
            }
            const placeholderHash = await bcrypt.hash(
                `${normalizedPhone}-${Date.now()}`,
                10,
            );
            user = await prisma.user.create({
                data: {
                    name: name || "Player",
                    phone: normalizedPhone,
                    email: normalizedEmail,
                    passwordHash: placeholderHash,
                    role,
                },
            });
        }
    }

    if (!user) {
        res.status(400).json({
            success: false,
            message: "Unable to resolve recipient user",
        });
        return;
    }

    const gameRecord = await prisma.allocatedGame.create({
        data: {
            organiserId: user.id,
            adminId: req.authUser!.id,
            room,
            totalGames: games,
            assignedGames: 0,
            playedGames: 0,
            paidVia,
            freeReason: paidVia === "Free" ? (freeReason ?? "Partner") : null,
            amount: paidVia === "Free" ? null : (amount ?? null),
            refNote: refNote ?? null,
        },
    });

    res.status(201).json({ success: true, game: gameRecord, user });
});

router.delete("/allocations/:id", async (req, res) => {
    const { id } = req.params;
    await prisma.allocatedGame.deleteMany({ where: { id } });
    res.status(200).json({ success: true });
});

router.get("/payments", async (_req, res) => {
    const allocations = await prisma.allocatedGame.findMany({
        include: {
            organiser: {
                select: { id: true, name: true, role: true },
            },
        },
        orderBy: { createdAt: "desc" },
    });

    let razorpayAmount = 0;
    let razorpayGames = 0;
    let paidToMeAmount = 0;
    let paidToMeGames = 0;
    let pendingAmount = 0;
    let pendingGames = 0;
    let freeGames = 0;

    const rows = allocations.map((alloc) => {
        const amt = alloc.amount ?? 0;
        if (alloc.paidVia === "Razorpay") {
            razorpayAmount += amt;
            razorpayGames += alloc.totalGames;
        } else if (alloc.paidVia === "Paid to me") {
            paidToMeAmount += amt;
            paidToMeGames += alloc.totalGames;
        } else if (alloc.paidVia === "Pending") {
            pendingAmount += amt;
            pendingGames += alloc.totalGames;
        } else if (alloc.paidVia === "Free") {
            freeGames += alloc.totalGames;
        }

        return {
            id: alloc.id,
            date: alloc.createdAt.toISOString(),
            who: alloc.organiser.name,
            type:
                alloc.organiser.role === "admin"
                    ? "Organiser (you)"
                    : alloc.organiser.role === "organiser"
                      ? "Organiser"
                      : "Solo",
            room: alloc.room,
            games: alloc.totalGames,
            paidVia: alloc.paidVia,
            amount: alloc.amount,
            reference:
                alloc.paidVia === "Free"
                    ? `Free · ${alloc.freeReason ?? "Partner"}`
                    : (alloc.refNote ?? "—"),
        };
    });

    res.status(200).json({
        success: true,
        totals: {
            razorpayAmount,
            razorpayGames,
            paidToMeAmount,
            paidToMeGames,
            pendingAmount,
            pendingGames,
            freeGames,
        },
        rows,
    });
});

router.patch("/payments/:id/mark-paid", async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.allocatedGame.findUnique({ where: { id } });
    if (!existing) {
        res.status(404).json({ success: false, message: "Payment not found" });
        return;
    }

    const updated = await prisma.allocatedGame.update({
        where: { id },
        data: { paidVia: "Paid to me" },
    });

    res.status(200).json({ success: true, payment: updated });
});

const DEFAULT_ROOMS = ["Room 1", "Room 2", "Room 3", "Room 4"];

router.get("/room-prices", async (_req, res) => {
    const stored = await prisma.roomPrice.findMany();
    const priceMap = new Map(stored.map((r) => [r.room, r.price]));
    const prices = DEFAULT_ROOMS.map((room) => ({
        room,
        price: priceMap.get(room) ?? 299,
    }));
    res.status(200).json({ success: true, prices });
});

const updateRoomPricesSchema = z.object({
    prices: z
        .array(
            z.object({
                room: z.string().trim().min(1),
                price: z.number().int().min(0),
            }),
        )
        .min(1),
});

router.put("/room-prices", async (req, res) => {
    const parsed = updateRoomPricesSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid prices",
        });
        return;
    }

    await prisma.$transaction(
        parsed.data.prices.map((item) =>
            prisma.roomPrice.upsert({
                where: { room: item.room },
                update: { price: item.price },
                create: { room: item.room, price: item.price },
            }),
        ),
    );

    res.status(200).json({ success: true, prices: parsed.data.prices });
});

router.get("/organisers/:id/teams", async (req, res) => {
    const organiserId = String(req.params.id ?? "").trim();
    const organiser = await prisma.user.findUnique({
        where: { id: organiserId },
        select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            createdAt: true,
        },
    });

    if (!organiser) {
        res.status(404).json({
            success: false,
            message: "Organiser not found",
        });
        return;
    }

    const [allocations, scheduledGames] = await Promise.all([
        prisma.allocatedGame.findMany({
            where: { organiserId },
            select: { totalGames: true, playedGames: true },
        }),
        prisma.scheduledGame.findMany({
            where: { organiserId },
            orderBy: { startsAt: "desc" },
            include: {
                teams: {
                    orderBy: { createdAt: "asc" },
                    include: {
                        members: { select: { id: true } },
                    },
                },
            },
        }),
    ]);

    const given = allocations.reduce((sum, a) => sum + a.totalGames, 0);
    const playedAlloc = allocations.reduce((sum, a) => sum + a.playedGames, 0);

    const teamAllocationIds = scheduledGames.flatMap((g) =>
        g.teams.map((t) => `scheduled:${t.id}`),
    );
    const sessions =
        teamAllocationIds.length > 0
            ? await prisma.soloGameSession.findMany({
                  where: { allocationId: { in: teamAllocationIds } },
                  orderBy: { updatedAt: "desc" },
                  select: {
                      allocationId: true,
                      status: true,
                      used: true,
                      gameState: true,
                  },
              })
            : [];

    const sessionByTeamId = new Map<string, (typeof sessions)[number]>();
    for (const s of sessions) {
        const teamId = s.allocationId?.slice("scheduled:".length);
        if (teamId && !sessionByTeamId.has(teamId)) {
            sessionByTeamId.set(teamId, s);
        }
    }

    const nowMs = Date.now();
    const entryWindowMs = env.scheduledGameEntryWindowMinutes * 60 * 1000;

    const rows = scheduledGames.flatMap((game) =>
        game.teams.map((team) => {
            const sess = sessionByTeamId.get(team.id);
            const isLeft = team.status === "Left" || sess?.status === "left";
            const isPlayed =
                !isLeft &&
                (team.status === "Completed" ||
                    team.status === "Finished" ||
                    sess?.status === "completed" ||
                    (sess?.used === true && sess?.status !== "left"));
            const isPlaying =
                !isLeft &&
                !isPlayed &&
                (team.status === "Playing" || team.status === "Ready");
            const entryClosed =
                nowMs > game.startsAt.getTime() + entryWindowMs &&
                team.status === "Scheduled";

            const displayStatus = isPlayed
                ? "Played"
                : isLeft
                  ? "Left"
                  : isPlaying
                    ? "Playing"
                    : entryClosed
                      ? "No-show"
                      : "Scheduled";

            let readingPct: string | null = null;
            let returnPct: string | null = null;
            const gs = (sess?.gameState ?? null) as Record<
                string,
                unknown
            > | null;
            if (isPlayed && gs && typeof gs === "object") {
                const scoresObj = gs.scores as
                    | Record<string, { reading?: number }>
                    | undefined;
                if (scoresObj && typeof scoresObj === "object") {
                    const readings = Object.values(scoresObj)
                        .map((r) => r?.reading)
                        .filter((v): v is number => typeof v === "number");
                    if (readings.length > 0) {
                        const avg =
                            readings.reduce((a, b) => a + b, 0) /
                            readings.length;
                        readingPct = `${Math.round(avg)}%`;
                    }
                }
                const cashVal =
                    typeof gs.cash === "number" ? gs.cash : undefined;
                if (cashVal !== undefined) {
                    const pct = ((cashVal - 10000000) / 10000000) * 100;
                    const sign = pct >= 0 ? "+" : "";
                    returnPct = `${sign}${pct.toFixed(1)}%`;
                }
            }

            return {
                id: team.id,
                gameId: game.id,
                gameName: game.name,
                room: game.room,
                startsAt: game.startsAt.toISOString(),
                teamName: team.teamName,
                captainName: team.captainName,
                phone: team.captainPhone || "—",
                membersCount: team.members.length,
                status: displayStatus,
                readingPct,
                returnPct,
            };
        }),
    );

    const assignedToTeams = rows.length;
    const playedTeamsCount = rows.filter((r) => r.status === "Played").length;
    const played = Math.max(playedAlloc, playedTeamsCount);
    const left = Math.max(0, given - played);

    res.status(200).json({
        success: true,
        organiser: {
            id: organiser.id,
            name: organiser.name,
            phone: organiser.phone ?? "—",
            email: organiser.email ?? "—",
            createdAt: organiser.createdAt.toISOString(),
        },
        summary: {
            given,
            assignedToTeams,
            played,
            left,
        },
        rows,
    });
});

export default router;
