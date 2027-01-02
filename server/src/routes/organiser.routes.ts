import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
    buildTeamGameDetailedReport,
    buildTeamGameResultDetail,
    computeScheduledGameStatus,
} from "../lib/game-results.js";
import { type AuthenticatedRequest, requireAuth } from "../middleware/auth.js";

const router = Router();

router.use(requireAuth);

const memberInputSchema = z.object({
    isCaptain: z.boolean(),
    name: z.string().trim().min(2, "Member name must be at least 2 characters"),
    phone: z
        .string()
        .trim()
        .regex(/^\d{10}$/, "Phone number must be 10 digits")
        .optional()
        .or(z.literal("")),
    email: z
        .string()
        .trim()
        .email("Valid email address is required")
        .optional()
        .or(z.literal("")),
});

const teamInputSchema = z
    .object({
        name: z.string().trim().min(2, "Team name must be at least 2 characters"),
        captainName: z.string().trim().optional(),
        captainPhone: z.string().trim().optional(),
        captainEmail: z.string().trim().optional(),
        memberNames: z.array(z.string().trim()).optional(),
        members: z.array(memberInputSchema).optional(),
    })
    .superRefine((data, ctx) => {
        if (data.members && data.members.length > 0) {
            if (data.members.length < 2) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["members"],
                    message: "A team must have at least 2 members",
                });
                return;
            }
            if (data.members.length > 10) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["members"],
                    message: "A team can have at most 10 members",
                });
                return;
            }
            const captain = data.members.find((m) => m.isCaptain) ?? data.members[0];
            if (!captain || !captain.phone || !/^\d{10}$/.test(captain.phone)) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["members"],
                    message: "Captain must have a valid 10-digit phone number",
                });
            }
            return;
        }

        if (!data.captainName || data.captainName.length < 2) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["captainName"],
                message: "Captain name must be at least 2 characters",
            });
        }
        if (!data.captainPhone || !/^\d{10}$/.test(data.captainPhone)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["captainPhone"],
                message: "Captain phone number must be 10 digits",
            });
        }
        if (
            data.captainEmail &&
            !z.string().email().safeParse(data.captainEmail).success
        ) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["captainEmail"],
                message: "Valid captain email is required",
            });
        }
        const cleanedMembers = (data.memberNames ?? []).filter(Boolean);
        if (cleanedMembers.length < 1) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["memberNames"],
                message: "At least 1 additional member (Member 2) is required",
            });
        } else if (cleanedMembers.length > 9) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["memberNames"],
                message: "A team can have at most 10 members (Captain + 9 members)",
            });
        } else if (cleanedMembers.some((m) => m.length < 2)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["memberNames"],
                message: "Each member name must be at least 2 characters",
            });
        }
    });

function extractTeamParts(data: z.infer<typeof teamInputSchema>) {
    if (data.members && data.members.length > 0) {
        const capIdx = data.members.findIndex((m) => m.isCaptain);
        const effIdx = capIdx >= 0 ? capIdx : 0;
        const captain = data.members[effIdx]!;
        const others = data.members
            .filter((_, idx) => idx !== effIdx)
            .map((m) => m.name.trim())
            .filter(Boolean)
            .slice(0, 9);
        return {
            captainName: captain.name.trim(),
            captainPhone: captain.phone?.trim() ?? "",
            captainEmail: captain.email?.trim() ?? "",
            otherMembers: others,
        };
    }

    return {
        captainName: (data.captainName ?? "").trim(),
        captainPhone: (data.captainPhone ?? "").trim(),
        captainEmail: (data.captainEmail ?? "").trim(),
        otherMembers: (data.memberNames ?? [])
            .map((m) => m.trim())
            .filter(Boolean)
            .slice(0, 9),
    };
}

function getTeamMemberSlots(otherMembers: string[]) {
    return {
        member2: otherMembers[0] ?? null,
        member3: otherMembers[1] ?? null,
        member4: otherMembers[2] ?? null,
        member5: otherMembers[3] ?? null,
        member6: otherMembers[4] ?? null,
        member7: otherMembers[5] ?? null,
        member8: otherMembers[6] ?? null,
        member9: otherMembers[7] ?? null,
        member10: otherMembers[8] ?? null,
    };
}

function readTeamSlotNames(team: {
    member2?: string | null;
    member3?: string | null;
    member4?: string | null;
    member5?: string | null;
    member6?: string | null;
    member7?: string | null;
    member8?: string | null;
    member9?: string | null;
    member10?: string | null;
}): string[] {
    return [
        team.member2,
        team.member3,
        team.member4,
        team.member5,
        team.member6,
        team.member7,
        team.member8,
        team.member9,
        team.member10,
    ].filter((n): n is string => Boolean(n && n.trim()));
}

async function resolvePlayerUser(input: {
    name: string;
    phone?: string | undefined;
    email?: string | undefined;
}) {
    const cleanPhone = input.phone && input.phone.trim() ? input.phone.trim() : null;
    const cleanEmail =
        input.email && input.email.trim() ? input.email.trim().toLowerCase() : null;

    if (cleanPhone) {
        const byPhone = await prisma.user.findUnique({
            where: { phone: cleanPhone },
        });
        if (byPhone) {
            return byPhone;
        }
    }

    if (!cleanPhone && cleanEmail) {
        const byEmail = await prisma.user.findFirst({
            where: { email: cleanEmail },
        });
        if (byEmail) {
            return byEmail;
        }
    }

    const passwordHash = await bcrypt.hash(
        `${cleanPhone ?? cleanEmail ?? input.name}-${Date.now()}`,
        10,
    );

    return prisma.user.create({
        data: {
            name: input.name.trim(),
            phone: cleanPhone,
            email: cleanEmail,
            passwordHash,
            role: "player",
        },
    });
}

function formatTeamResponse(team: {
    id: string;
    name: string;
    scheduledIn: string | null;
    member2?: string | null;
    member3?: string | null;
    member4?: string | null;
    member5?: string | null;
    member6?: string | null;
    member7?: string | null;
    member8?: string | null;
    member9?: string | null;
    member10?: string | null;
    captain: { id: string; name: string; phone: string | null; email: string | null };
    members: Array<{
        isCaptain: boolean;
        user: { id: string; name: string; phone: string | null; email: string | null };
    }>;
}) {
    const slotNames = readTeamSlotNames(team);
    if (slotNames.length > 0) {
        const allNames = [team.captain.name, ...slotNames];
        return {
            id: team.id,
            name: team.name,
            captainName: team.captain.name,
            captainPhone: team.captain.phone ?? "—",
            captainEmail: team.captain.email ?? "",
            members: allNames.join(", "),
            memberNames: slotNames,
            memberList: [
                {
                    id: team.captain.id,
                    isCaptain: true,
                    name: team.captain.name,
                    phone: team.captain.phone ?? "",
                    email: team.captain.email ?? "",
                },
                ...slotNames.map((n, idx) => ({
                    id: `${team.id}-m${idx + 2}`,
                    isCaptain: false,
                    name: n,
                    phone: "",
                    email: "",
                })),
            ],
            scheduledIn: team.scheduledIn,
        };
    }

    const ordered = [...team.members].sort(
        (a, b) => Number(b.isCaptain) - Number(a.isCaptain),
    );
    const fallbackSlotNames = ordered
        .filter((m) => !m.isCaptain)
        .map((m) => m.user.name);
    return {
        id: team.id,
        name: team.name,
        captainName: team.captain.name,
        captainPhone: team.captain.phone ?? "—",
        captainEmail: team.captain.email ?? "",
        members: ordered.map((m) => m.user.name).join(", "),
        memberNames: fallbackSlotNames,
        memberList: ordered.map((m) => ({
            id: m.user.id,
            isCaptain: m.isCaptain,
            name: m.user.name,
            phone: m.user.phone ?? "",
            email: m.user.email ?? "",
        })),
        scheduledIn: team.scheduledIn,
    };
}

router.get("/dashboard", async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;

    const [games, scheduledGames] = await Promise.all([
        prisma.allocatedGame.findMany({
            where: { organiserId: userId },
            orderBy: { createdAt: "desc" },
        }),
        prisma.scheduledGame.findMany({
            where: { organiserId: userId },
            include: {
                _count: { select: { teams: true } },
            },
            orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
        }),
    ]);

    const allocatedToYou = games.reduce((sum, g) => sum + g.totalGames, 0);
    const assignedToScheduledGames = scheduledGames.reduce(
        (sum, sg) => sum + sg._count.teams,
        0,
    );
    const availableToAssign = Math.max(
        0,
        allocatedToYou - assignedToScheduledGames,
    );

    const roomAllocated: Record<string, number> = {};
    for (const g of games) {
        roomAllocated[g.room] = (roomAllocated[g.room] ?? 0) + g.totalGames;
    }
    const roomAssigned: Record<string, number> = {};
    for (const sg of scheduledGames) {
        roomAssigned[sg.room] = (roomAssigned[sg.room] ?? 0) + sg._count.teams;
    }
    const rooms = Array.from(new Set(games.map((g) => g.room)));
    const roomBalances: Record<string, number> = {};
    for (const r of rooms) {
        roomBalances[r] = Math.max(
            0,
            (roomAllocated[r] ?? 0) - (roomAssigned[r] ?? 0),
        );
    }

    const payments = games.map((g) => ({
        id: g.id,
        date: g.createdAt.toISOString(),
        room: g.room,
        games: g.totalGames,
        amount: g.amount ?? 0,
        paidVia: g.paidVia,
        reference:
            g.paidVia === "Free"
                ? ["Free", g.freeReason ?? "Partner", g.refNote?.trim()]
                      .filter(Boolean)
                      .join(" - ")
                : (g.refNote ?? "—"),
    }));

    const formattedScheduledGames = scheduledGames.map((sg) => ({
        id: sg.id,
        name: sg.name,
        room: sg.room,
        starts: sg.startsAt.toLocaleString("en-IN", {
            day: "2-digit",
            month: "2-digit",
            year: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Kolkata",
        }),
        teams: sg._count.teams,
        status: sg.status,
    }));

    res.status(200).json({
        success: true,
        stats: {
            allocatedToYou,
            assignedToScheduledGames,
            availableToAssign,
            scheduledGamesCount: scheduledGames.length,
            rooms,
            roomBalances,
        },
        scheduledGames: formattedScheduledGames,
        payments,
    });
});

const scheduleGameSchema = z.object({
    name: z.string().trim().min(2, "Game name must be at least 2 characters"),
    room: z.string().trim().min(1, "Room is required"),
    startsAt: z.string().trim().min(1, "Start date and time are required"),
    teamIds: z
        .array(z.string().trim().min(1))
        .min(2, "Select at least 2 teams")
        .max(10, "A game can have at most 10 teams"),
});

router.post("/schedule", async (req: AuthenticatedRequest, res) => {
    const parsed = scheduleGameSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid schedule data",
        });
        return;
    }

    const organiserId = req.authUser!.id;
    const { name, room, startsAt, teamIds } = parsed.data;
    const uniqueTeamIds = Array.from(new Set(teamIds));

    if (uniqueTeamIds.length < 2 || uniqueTeamIds.length > 10) {
        res.status(400).json({
            success: false,
            message: "A game must have between 2 and 10 teams",
        });
        return;
    }

    const startDate = new Date(startsAt);
    if (Number.isNaN(startDate.getTime())) {
        res.status(400).json({
            success: false,
            message: "Invalid date or start time",
        });
        return;
    }
    if (startDate.getTime() <= Date.now()) {
        res.status(400).json({
            success: false,
            message: "Start time cannot be in the past",
        });
        return;
    }

    const [allocationsInRoom, existingScheduledInRoom, selectedTeams] =
        await Promise.all([
            prisma.allocatedGame.findMany({
                where: { organiserId, room },
                select: { totalGames: true },
            }),
            prisma.scheduledGameTeam.count({
                where: {
                    scheduledGame: { organiserId, room },
                },
            }),
            prisma.team.findMany({
                where: {
                    organiserId,
                    id: { in: uniqueTeamIds },
                },
                include: {
                    captain: {
                        select: { id: true, name: true, phone: true, email: true },
                    },
                    members: {
                        include: {
                            user: {
                                select: {
                                    id: true,
                                    name: true,
                                    phone: true,
                                    email: true,
                                },
                            },
                        },
                    },
                },
            }),
        ]);

    if (selectedTeams.length !== uniqueTeamIds.length) {
        res.status(404).json({
            success: false,
            message: "One or more selected teams were not found",
        });
        return;
    }

    const totalAllocatedInRoom = allocationsInRoom.reduce(
        (sum, a) => sum + a.totalGames,
        0,
    );
    const availableInRoom = Math.max(
        0,
        totalAllocatedInRoom - existingScheduledInRoom,
    );

    if (uniqueTeamIds.length > availableInRoom) {
        res.status(400).json({
            success: false,
            message: `Only ${availableInRoom} games available in ${room}, cannot schedule ${uniqueTeamIds.length} teams`,
        });
        return;
    }

    const formattedDateLabel = startDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        timeZone: "Asia/Kolkata",
    });
    const scheduledLabel = `${name} · ${formattedDateLabel}`;

    const createdGame = await prisma.$transaction(async (tx) => {
        const game = await tx.scheduledGame.create({
            data: {
                organiserId,
                name,
                room,
                startsAt: startDate,
                status: "Scheduled",
                teams: {
                    create: selectedTeams.map((team) => {
                        const slotNames = readTeamSlotNames(team);
                        const snapshotMembers =
                            slotNames.length > 0
                                ? [
                                      {
                                          userId: team.captain.id,
                                          name: team.captain.name,
                                          phone: team.captain.phone,
                                          email: team.captain.email,
                                          isCaptain: true,
                                      },
                                      ...slotNames.map((n) => ({
                                          userId: null,
                                          name: n,
                                          phone: null,
                                          email: null,
                                          isCaptain: false,
                                      })),
                                  ]
                                : team.members.map((tm) => ({
                                      userId: tm.user.id,
                                      name: tm.user.name,
                                      phone: tm.user.phone,
                                      email: tm.user.email,
                                      isCaptain: tm.isCaptain,
                                  }));

                        return {
                            teamId: team.id,
                            teamName: team.name,
                            captainName: team.captain.name,
                            captainPhone: team.captain.phone ?? "",
                            captainEmail: team.captain.email,
                            status: "Scheduled",
                            members: {
                                create: snapshotMembers,
                            },
                        };
                    }),
                },
            },
            include: {
                _count: { select: { teams: true } },
            },
        });

        await tx.team.updateMany({
            where: { id: { in: uniqueTeamIds }, organiserId },
            data: { scheduledIn: scheduledLabel },
        });

        return game;
    });

    res.status(201).json({
        success: true,
        scheduledGame: {
            id: createdGame.id,
            name: createdGame.name,
            room: createdGame.room,
            startsAt: createdGame.startsAt.toISOString(),
            teams: createdGame._count.teams,
            status: createdGame.status,
        },
    });
});

router.get("/schedule/:id", async (req: AuthenticatedRequest, res) => {
    const organiserId = req.authUser!.id;
    const id = String(req.params.id);
    const game = await prisma.scheduledGame.findFirst({
        where: { id, organiserId },
        include: {
            teams: {
                select: { teamId: true },
            },
        },
    });
    if (!game) {
        res.status(404).json({ success: false, message: "Scheduled game not found" });
        return;
    }
    res.status(200).json({
        success: true,
        scheduledGame: {
            id: game.id,
            name: game.name,
            room: game.room,
            startsAt: game.startsAt.toISOString(),
            status: game.status,
            teamIds: game.teams.map((t) => t.teamId).filter((tid): tid is string => Boolean(tid)),
        },
    });
});

router.put("/schedule/:id", async (req: AuthenticatedRequest, res) => {
    const parsed = scheduleGameSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid schedule data",
        });
        return;
    }

    const organiserId = req.authUser!.id;
    const id = String(req.params.id);
    const { name, room, startsAt, teamIds } = parsed.data;
    const uniqueTeamIds = Array.from(new Set(teamIds));

    if (uniqueTeamIds.length < 2 || uniqueTeamIds.length > 10) {
        res.status(400).json({
            success: false,
            message: "A game must have between 2 and 10 teams",
        });
        return;
    }

    const existingGame = await prisma.scheduledGame.findFirst({
        where: { id, organiserId },
        include: {
            teams: { select: { id: true, teamId: true } },
        },
    });
    if (!existingGame) {
        res.status(404).json({ success: false, message: "Scheduled game not found" });
        return;
    }
    if (existingGame.status === "Finished") {
        res.status(400).json({ success: false, message: "Cannot edit a finished game" });
        return;
    }

    const startDate = new Date(startsAt);
    if (Number.isNaN(startDate.getTime())) {
        res.status(400).json({ success: false, message: "Invalid date or start time" });
        return;
    }
    const timeChanged = Math.abs(startDate.getTime() - existingGame.startsAt.getTime()) > 60_000;
    if (timeChanged && startDate.getTime() <= Date.now()) {
        res.status(400).json({ success: false, message: "Start time cannot be in the past" });
        return;
    }

    const [allocationsInRoom, otherScheduledInRoom, selectedTeams] = await Promise.all([
        prisma.allocatedGame.findMany({
            where: { organiserId, room },
            select: { totalGames: true },
        }),
        prisma.scheduledGameTeam.count({
            where: {
                scheduledGame: {
                    organiserId,
                    room,
                    id: { not: existingGame.id },
                },
            },
        }),
        prisma.team.findMany({
            where: {
                organiserId,
                id: { in: uniqueTeamIds },
            },
            include: {
                captain: {
                    select: { id: true, name: true, phone: true, email: true },
                },
                members: {
                    include: {
                        user: {
                            select: { id: true, name: true, phone: true, email: true },
                        },
                    },
                },
            },
        }),
    ]);

    if (selectedTeams.length !== uniqueTeamIds.length) {
        res.status(404).json({
            success: false,
            message: "One or more selected teams were not found",
        });
        return;
    }

    const totalAllocatedInRoom = allocationsInRoom.reduce((sum, a) => sum + a.totalGames, 0);
    const availableInRoom = Math.max(0, totalAllocatedInRoom - otherScheduledInRoom);
    if (uniqueTeamIds.length > availableInRoom) {
        res.status(400).json({
            success: false,
            message: `Only ${availableInRoom} games available in ${room}, cannot schedule ${uniqueTeamIds.length} teams`,
        });
        return;
    }

    const formattedDateLabel = startDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        timeZone: "Asia/Kolkata",
    });
    const scheduledLabel = `${name} · ${formattedDateLabel}`;

    const existingTeamIds = new Set(
        existingGame.teams.map((t) => t.teamId).filter((tid): tid is string => Boolean(tid)),
    );
    const nextTeamIdSet = new Set(uniqueTeamIds);
    const removedTeamIds = Array.from(existingTeamIds).filter((tid) => !nextTeamIdSet.has(tid));
    const addedTeams = selectedTeams.filter((t) => !existingTeamIds.has(t.id));

    const updatedGame = await prisma.$transaction(async (tx) => {
        if (removedTeamIds.length > 0) {
            await tx.scheduledGameTeam.deleteMany({
                where: {
                    scheduledGameId: existingGame.id,
                    teamId: { in: removedTeamIds },
                },
            });
            await tx.team.updateMany({
                where: { id: { in: removedTeamIds }, organiserId },
                data: { scheduledIn: null },
            });
        }

        for (const team of addedTeams) {
            const slotNames = readTeamSlotNames(team);
            const snapshotMembers =
                slotNames.length > 0
                    ? [
                          {
                              userId: team.captain.id,
                              name: team.captain.name,
                              phone: team.captain.phone,
                              email: team.captain.email,
                              isCaptain: true,
                          },
                          ...slotNames.map((n) => ({
                              userId: null,
                              name: n,
                              phone: null,
                              email: null,
                              isCaptain: false,
                          })),
                      ]
                    : team.members.map((tm) => ({
                          userId: tm.user.id,
                          name: tm.user.name,
                          phone: tm.user.phone,
                          email: tm.user.email,
                          isCaptain: tm.isCaptain,
                      }));

            await tx.scheduledGameTeam.create({
                data: {
                    scheduledGameId: existingGame.id,
                    teamId: team.id,
                    teamName: team.name,
                    captainName: team.captain.name,
                    captainPhone: team.captain.phone ?? "",
                    captainEmail: team.captain.email,
                    status: "Scheduled",
                    members: {
                        create: snapshotMembers,
                    },
                },
            });
        }

        const game = await tx.scheduledGame.update({
            where: { id: existingGame.id },
            data: {
                name,
                room,
                startsAt: startDate,
            },
            include: {
                _count: { select: { teams: true } },
            },
        });

        await tx.team.updateMany({
            where: { id: { in: uniqueTeamIds }, organiserId },
            data: { scheduledIn: scheduledLabel },
        });

        return game;
    });

    res.status(200).json({
        success: true,
        scheduledGame: {
            id: updatedGame.id,
            name: updatedGame.name,
            room: updatedGame.room,
            startsAt: updatedGame.startsAt.toISOString(),
            teams: updatedGame._count.teams,
            status: updatedGame.status,
        },
    });
});

router.get("/teams", async (req: AuthenticatedRequest, res) => {
    const teams = await prisma.team.findMany({
        where: { organiserId: req.authUser!.id },
        include: {
            captain: {
                select: { id: true, name: true, phone: true, email: true },
            },
            members: {
                include: {
                    user: {
                        select: { id: true, name: true, phone: true, email: true },
                    },
                },
            },
        },
        orderBy: { createdAt: "desc" },
    });

    res.status(200).json({
        success: true,
        teams: teams.map(formatTeamResponse),
    });
});

router.post("/teams", async (req: AuthenticatedRequest, res) => {
    const parsed = teamInputSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid team data",
        });
        return;
    }

    const organiserId = req.authUser!.id;
    const { name } = parsed.data;
    const { captainName, captainPhone, captainEmail, otherMembers } =
        extractTeamParts(parsed.data);

    const existing = await prisma.team.findUnique({
        where: { organiserId_name: { organiserId, name } },
    });
    if (existing) {
        res.status(409).json({
            success: false,
            message: `Team "${name}" already exists`,
        });
        return;
    }

    const captainUser = await resolvePlayerUser({
        name: captainName,
        phone: captainPhone,
        email: captainEmail,
    });

    const created = await prisma.team.create({
        data: {
            name,
            organiserId,
            captainId: captainUser.id,
            ...getTeamMemberSlots(otherMembers),
            members: {
                create: [{ userId: captainUser.id, isCaptain: true }],
            },
        },
        include: {
            captain: {
                select: { id: true, name: true, phone: true, email: true },
            },
            members: {
                include: {
                    user: {
                        select: { id: true, name: true, phone: true, email: true },
                    },
                },
            },
        },
    });

    res.status(201).json({
        success: true,
        team: formatTeamResponse(created),
    });
});

router.put("/teams/:id", async (req: AuthenticatedRequest, res) => {
    const parsed = teamInputSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message ?? "Invalid team data",
        });
        return;
    }

    const organiserId = req.authUser!.id;
    const id = String(req.params.id);
    const { name } = parsed.data;
    const { captainName, captainPhone, captainEmail, otherMembers } =
        extractTeamParts(parsed.data);

    const existingTeam = await prisma.team.findFirst({
        where: { id, organiserId },
    });
    if (!existingTeam) {
        res.status(404).json({ success: false, message: "Team not found" });
        return;
    }

    if (existingTeam.name !== name) {
        const duplicate = await prisma.team.findUnique({
            where: { organiserId_name: { organiserId, name } },
        });
        if (duplicate) {
            res.status(409).json({
                success: false,
                message: `Team "${name}" already exists`,
            });
            return;
        }
    }

    const captainUser = await resolvePlayerUser({
        name: captainName,
        phone: captainPhone,
        email: captainEmail,
    });

    const updated = await prisma.team.update({
        where: { id },
        data: {
            name,
            captainId: captainUser.id,
            ...getTeamMemberSlots(otherMembers),
            members: {
                deleteMany: {},
                create: [{ userId: captainUser.id, isCaptain: true }],
            },
        },
        include: {
            captain: {
                select: { id: true, name: true, phone: true, email: true },
            },
            members: {
                include: {
                    user: {
                        select: { id: true, name: true, phone: true, email: true },
                    },
                },
            },
        },
    });

    res.status(200).json({
        success: true,
        team: formatTeamResponse(updated),
    });
});

router.delete("/teams/:id", async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const existing = await prisma.team.findFirst({
        where: { id, organiserId: req.authUser!.id },
    });
    if (!existing) {
        res.status(404).json({ success: false, message: "Team not found" });
        return;
    }
    if (existing.scheduledIn) {
        res.status(400).json({
            success: false,
            message: "Cannot remove a scheduled team",
        });
        return;
    }

    await prisma.team.delete({ where: { id } });
    res.status(200).json({ success: true });
});

router.get("/live", async (req: AuthenticatedRequest, res) => {
    const organiserId = req.authUser!.id;
    const requestedGameId =
        typeof req.query.gameId === "string" ? req.query.gameId : undefined;

    const games = await prisma.scheduledGame.findMany({
        where: { organiserId },
        include: {
            teams: {
                orderBy: { teamName: "asc" },
            },
        },
        orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
    });

    if (games.length === 0) {
        res.status(200).json({
            success: true,
            games: [],
            activeGame: null,
        });
        return;
    }

    const allAllocationIds = games.flatMap((g) =>
        g.teams.map((t) => `scheduled:${t.id}`),
    );
    const allLiveSessions =
        allAllocationIds.length > 0
            ? await prisma.soloGameSession.findMany({
                  where: { allocationId: { in: allAllocationIds } },
                  orderBy: { updatedAt: "desc" },
                  select: {
                      allocationId: true,
                      currentRound: true,
                      currentScreen: true,
                      status: true,
                      used: true,
                  },
              })
            : [];
    const allSessionByTeamId = new Map<
        string,
        (typeof allLiveSessions)[number]
    >();
    for (const s of allLiveSessions) {
        const teamId = s.allocationId?.slice("scheduled:".length);
        if (teamId && !allSessionByTeamId.has(teamId)) {
            allSessionByTeamId.set(teamId, s);
        }
    }

    const gamesWithComputedStatus = games.map((g) => ({
        game: g,
        computedStatus: computeScheduledGameStatus(
            g.startsAt,
            g.teams,
            allSessionByTeamId,
        ),
    }));

    const activeEntry =
        (requestedGameId
            ? gamesWithComputedStatus.find((x) => x.game.id === requestedGameId)
            : undefined) ??
        gamesWithComputedStatus.find((x) => x.computedStatus === "Live") ??
        gamesWithComputedStatus.find((x) => x.computedStatus === "Scheduled") ??
        gamesWithComputedStatus[0]!;
    const active = activeEntry.game;
    const sessionByTeamId = allSessionByTeamId;

    res.status(200).json({
        success: true,
        games: gamesWithComputedStatus.map(({ game: g, computedStatus }) => ({
            id: g.id,
            name: g.name,
            room: g.room,
            startsAt: g.startsAt.toISOString(),
            teamsCount: g.teams.length,
            status: computedStatus,
        })),
        activeGame: {
            id: active.id,
            name: active.name,
            room: active.room,
            startsAt: active.startsAt.toISOString(),
            status: active.status,
            teams: active.teams.map((t) => {
                const sess = sessionByTeamId.get(t.id);
                const isLeft =
                    t.status === "Left" || sess?.status === "left";
                const isCompleted =
                    !isLeft &&
                    (t.status === "Completed" ||
                        t.status === "Finished" ||
                        sess?.status === "completed" ||
                        (sess?.used === true && sess?.status !== "left"));
                const displayStatus = isLeft
                    ? "Left"
                    : isCompleted
                      ? "Completed"
                      : t.status === "Scheduled"
                        ? "Not logged in"
                        : t.status;
                return {
                    id: t.id,
                    teamName: t.teamName,
                    captainName: t.captainName,
                    captainPhone: t.captainPhone,
                    status: displayStatus,
                    currentRound: isCompleted ? 5 : (sess?.currentRound ?? 1),
                };
            }),
        },
    });
});

router.get("/results", async (req: AuthenticatedRequest, res) => {
    const organiserId = req.authUser!.id;
    const scheduledGames = await prisma.scheduledGame.findMany({
        where: { organiserId },
        orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
        take: 60,
        include: {
            teams: { select: { id: true, status: true } },
        },
    });

    const teamAllocationIds = scheduledGames.flatMap((g) =>
        g.teams.map((t) => `scheduled:${t.id}`),
    );
    const teamSessions =
        teamAllocationIds.length > 0
            ? await prisma.soloGameSession.findMany({
                  where: { allocationId: { in: teamAllocationIds } },
                  orderBy: { updatedAt: "desc" },
                  select: { allocationId: true, status: true },
              })
            : [];
    const sessionByTeamId = new Map<string, (typeof teamSessions)[number]>();
    for (const s of teamSessions) {
        const tid = s.allocationId?.slice("scheduled:".length);
        if (tid && !sessionByTeamId.has(tid)) {
            sessionByTeamId.set(tid, s);
        }
    }

    const results = scheduledGames.map((g) => ({
        id: `team-${g.id}`,
        kind: "team" as const,
        name: g.name,
        typeLabel: `Team (${g.teams.length})`,
        room: g.room,
        status: computeScheduledGameStatus(g.startsAt, g.teams, sessionByTeamId),
        updatedAt: g.startsAt.toISOString(),
    }));

    res.status(200).json({ success: true, results });
});

router.get("/results/:id", async (req: AuthenticatedRequest, res) => {
    const organiserId = req.authUser!.id;
    const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const id = (rawId ?? "").trim();
    if (!id) {
        res.status(400).json({ success: false, message: "Result ID is required" });
        return;
    }

    const gameId = id.startsWith("team-") ? id.slice("team-".length) : id;
    const result = await buildTeamGameResultDetail(gameId, organiserId);
    if (!result) {
        res.status(404).json({ success: false, message: "Team game result not found" });
        return;
    }

    res.status(200).json({
        success: true,
        kind: "team",
        result,
    });
});

router.get("/results/:id/detailed", async (req: AuthenticatedRequest, res) => {
    const organiserId = req.authUser!.id;
    const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const id = (rawId ?? "").trim();
    if (!id) {
        res.status(400).json({ success: false, message: "Result ID is required" });
        return;
    }

    const gameId = id.startsWith("team-") ? id.slice("team-".length) : id;
    const report = await buildTeamGameDetailedReport(gameId, organiserId);
    if (!report) {
        res.status(404).json({ success: false, message: "Team game result not found" });
        return;
    }

    res.status(200).json({
        success: true,
        report,
    });
});

export default router;
