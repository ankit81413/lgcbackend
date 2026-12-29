import { prisma } from "./prisma.js";
import { env } from "../config/env.js";

const RESULT_INITIAL_FUNDS = 10_000_000;
const RESULT_MAX_READING = 81;
const RESULT_MAX_REASONING = 54;
const ARCHETYPE_TITLES = [
    ["Risk Averse", "The Over Thinker", "Chief Investment Officer"],
    ["Conservative", "Balanced", "Opportunist"],
    ["Novice", "Amateur", "Speculator"],
] as const;

export function computeGameResultMetrics(gameState: unknown) {
    const gs =
        gameState && typeof gameState === "object"
            ? (gameState as Record<string, unknown>)
            : {};
    const scores =
        gs.scores && typeof gs.scores === "object"
            ? (gs.scores as Record<string, unknown>)
            : {};
    const totalReading = Number(scores.totalReading ?? 0);
    const totalReasoning = Number(scores.totalReasoning ?? 0);
    const roundScores =
        gs.roundScores && typeof gs.roundScores === "object"
            ? (gs.roundScores as Record<string, unknown>)
            : null;
    const totalReasoningMaximum = roundScores
        ? Object.values(roundScores).reduce<number>((sum, entry) => {
              if (!entry || typeof entry !== "object") return sum;
              const maxVal = Number(
                  (entry as Record<string, unknown>).maxReasoningScore ?? 0,
              );
              return Number.isFinite(maxVal) && maxVal > 0 ? sum + maxVal : sum;
          }, 0)
        : 0;
    const reasoningDenom =
        totalReasoningMaximum > 0 ? totalReasoningMaximum : RESULT_MAX_REASONING;
    const readingPercentage = Number.isFinite(totalReading)
        ? Math.min(100, Math.max(0, Math.round((totalReading / RESULT_MAX_READING) * 100)))
        : 0;
    const reasoningPercentage =
        Number.isFinite(totalReasoning) && reasoningDenom > 0
            ? Math.min(100, Math.max(0, Math.round((totalReasoning / reasoningDenom) * 100)))
            : 0;

    const rawCash = gs.cash;
    const cash =
        typeof rawCash === "number" && Number.isFinite(rawCash)
            ? rawCash
            : RESULT_INITIAL_FUNDS;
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

    const portfolioValue = Math.round(cash + holdingsValue);
    const returnPercentage = Number(
        (((portfolioValue - RESULT_INITIAL_FUNDS) / RESULT_INITIAL_FUNDS) * 100).toFixed(1),
    );
    const readTier = readingPercentage >= 65 ? 0 : readingPercentage >= 35 ? 1 : 2;
    const moneyTier = returnPercentage <= -3 ? 0 : returnPercentage >= 3 ? 2 : 1;
    const archetype = ARCHETYPE_TITLES[readTier][moneyTier];

    return {
        readingPercentage,
        reasoningPercentage,
        returnPercentage,
        portfolioValue,
        archetype,
    };
}

export function formatSessionStatusLabel(status: string): string {
    switch (status) {
        case "completed":
            return "Completed";
        case "in_progress":
            return "Playing";
        case "left":
            return "Left";
        case "expired":
            return "Expired";
        default:
            return status;
    }
}

export function computeScheduledGameStatus(
    startsAt: Date,
    teams: Array<{ id: string; status: string }>,
    sessionByTeamId: Map<string, { status: string }>,
): "Scheduled" | "Live" | "Completed" | "Expired" {
    const nowMs = Date.now();
    const startsMs = startsAt.getTime();
    if (nowMs < startsMs) {
        return "Scheduled";
    }
    const allTeamsCompleted =
        teams.length > 0 &&
        teams.every((t) => {
            const sess = sessionByTeamId.get(t.id);
            return sess?.status === "completed" || t.status === "Completed";
        });
    if (allTeamsCompleted) {
        return "Completed";
    }
    const durationPlusGraceMs =
        (env.scheduledGameDurationMinutes + 60) * 60 * 1000;
    if (nowMs > startsMs + durationPlusGraceMs) {
        return "Expired";
    }
    return "Live";
}

export async function buildTeamGameResultDetail(
    gameId: string,
    organiserId?: string,
) {
    const game = await prisma.scheduledGame.findFirst({
        where: organiserId ? { id: gameId, organiserId } : { id: gameId },
        include: {
            organiser: { select: { name: true } },
            teams: { orderBy: { createdAt: "asc" } },
        },
    });
    if (!game) {
        return null;
    }

    const allocationIds = game.teams.map((t) => `scheduled:${t.id}`);
    const sessions =
        allocationIds.length > 0
            ? await prisma.soloGameSession.findMany({
                  where: { allocationId: { in: allocationIds } },
                  orderBy: { updatedAt: "desc" },
                  select: {
                      id: true,
                      allocationId: true,
                      status: true,
                      updatedAt: true,
                      gameState: true,
                  },
              })
            : [];

    const sessionByTeamId = new Map<string, (typeof sessions)[number]>();
    for (const s of sessions) {
        const tid = s.allocationId?.slice("scheduled:".length);
        if (tid && !sessionByTeamId.has(tid)) {
            sessionByTeamId.set(tid, s);
        }
    }

    const teams = game.teams.map((t) => {
        const sess = sessionByTeamId.get(t.id);
        if (!sess) {
            return {
                teamId: t.id,
                teamName: t.teamName,
                captainName: t.captainName,
                joined: false,
                completed: false,
                status: t.status,
                readingPercentage: null,
                returnPercentage: null,
                archetype: null,
                finishedAt: null,
            };
        }
        const metrics = computeGameResultMetrics(sess.gameState);
        const completed = sess.status === "completed" || t.status === "Completed";
        return {
            teamId: t.id,
            teamName: t.teamName,
            captainName: t.captainName,
            joined: true,
            completed,
            status: formatSessionStatusLabel(sess.status),
            readingPercentage: metrics.readingPercentage,
            returnPercentage: metrics.returnPercentage,
            archetype: metrics.archetype,
            finishedAt: sess.updatedAt.toISOString(),
        };
    });

    const completedTeams = teams.filter(
        (t): t is typeof t & { readingPercentage: number; returnPercentage: number } =>
            t.joined &&
            t.completed &&
            t.readingPercentage !== null &&
            t.returnPercentage !== null,
    );

    const bestMarketRead =
        [...completedTeams].sort(
            (a, b) => b.readingPercentage - a.readingPercentage,
        )[0] ?? null;
    const moneyChampion =
        [...completedTeams].sort(
            (a, b) => b.returnPercentage - a.returnPercentage,
        )[0] ?? null;

    return {
        id: `team-${game.id}`,
        gameName: game.name,
        organiserName: game.organiser.name,
        room: game.room,
        date: game.startsAt.toISOString(),
        teamsCount: game.teams.length,
        status: computeScheduledGameStatus(
            game.startsAt,
            game.teams,
            sessionByTeamId,
        ),
        bestMarketRead: bestMarketRead
            ? {
                  teamName: bestMarketRead.teamName,
                  readingPercentage: bestMarketRead.readingPercentage,
              }
            : null,
        moneyChampion: moneyChampion
            ? {
                  teamName: moneyChampion.teamName,
                  returnPercentage: moneyChampion.returnPercentage,
              }
            : null,
        teams,
    };
}
