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

    const sessionIds = sessions.map((s) => s.id);
    const roundColsBySessionId = new Map<
        string,
        {
            round1Data: unknown;
            round2Data: unknown;
            round3Data: unknown;
            wildcardData: unknown;
            round4Data: unknown;
            round5Data: unknown;
        }
    >();
    if (sessionIds.length > 0) {
        const roundRows = await prisma.$queryRaw<
            Array<{
                id: string;
                round1Data: unknown;
                round2Data: unknown;
                round3Data: unknown;
                wildcardData: unknown;
                round4Data: unknown;
                round5Data: unknown;
            }>
        >`
            SELECT id, "round1Data", "round2Data", "round3Data", "wildcardData", "round4Data", "round5Data"
            FROM "solo_game_sessions"
            WHERE id = ANY(${sessionIds})
        `;
        for (const row of roundRows) {
            roundColsBySessionId.set(row.id, row);
        }
    }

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

export async function buildTeamGameDetailedReport(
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

    const sessionIds = sessions.map((s) => s.id);
    const roundColsBySessionId = new Map<
        string,
        {
            round1Data: unknown;
            round2Data: unknown;
            round3Data: unknown;
            wildcardData: unknown;
            round4Data: unknown;
            round5Data: unknown;
        }
    >();
    if (sessionIds.length > 0) {
        const roundRows = await prisma.$queryRaw<
            Array<{
                id: string;
                round1Data: unknown;
                round2Data: unknown;
                round3Data: unknown;
                wildcardData: unknown;
                round4Data: unknown;
                round5Data: unknown;
            }>
        >`
            SELECT id, "round1Data", "round2Data", "round3Data", "wildcardData", "round4Data", "round5Data"
            FROM "solo_game_sessions"
            WHERE id = ANY(${sessionIds})
        `;
        for (const row of roundRows) {
            roundColsBySessionId.set(row.id, row);
        }
    }

    const sessionByTeamId = new Map<string, (typeof sessions)[number]>();
    for (const s of sessions) {
        const tid = s.allocationId?.slice("scheduled:".length);
        if (tid && !sessionByTeamId.has(tid)) {
            sessionByTeamId.set(tid, s);
        }
    }

    const INITIAL_FUNDS_VAL = 10_000_000;
    const MAX_READING_VAL = 81;

    const teams = game.teams.map((t) => {
        const sess = sessionByTeamId.get(t.id);
        if (!sess) {
            return {
                teamId: t.id,
                teamName: t.teamName,
                captainName: t.captainName,
                captainPhone: t.captainPhone,
                joined: false,
                completed: false,
                status: t.status,
                finishedAt: null,
                totalReading: 0,
                maxReading: MAX_READING_VAL,
                readingPercentage: 0,
                totalReasoning: 0,
                maxReasoning: 0,
                reasoningPercentage: 0,
                cash: INITIAL_FUNDS_VAL,
                holdingsValue: 0,
                portfolioValue: INITIAL_FUNDS_VAL,
                totalProfit: 0,
                returnPercentage: 0,
                currentHoldings: {} as Record<string, { units: number; price: number; value: number }>,
                rounds: [] as unknown[],
            };
        }

        const gs =
            sess.gameState && typeof sess.gameState === "object"
                ? (sess.gameState as Record<string, unknown>)
                : {};
        const scores =
            gs.scores && typeof gs.scores === "object"
                ? (gs.scores as Record<string, unknown>)
                : {};
        const totalReading = Math.max(0, Number(scores.totalReading ?? 0));
        const readingPercentage = Number.isFinite(totalReading)
            ? Math.min(100, Math.max(0, Math.round((totalReading / MAX_READING_VAL) * 100)))
            : 0;
        const totalReasoning = Number(scores.totalReasoning ?? 0);

        const roundScoresObj =
            gs.roundScores && typeof gs.roundScores === "object"
                ? (gs.roundScores as Record<string, Record<string, unknown>>)
                : {};
        const maxReasoning = Object.values(roundScoresObj).reduce(
            (sum, rs) => sum + Number(rs?.maxReasoningScore ?? 0),
            0,
        );
        const reasoningPercentage =
            maxReasoning > 0
                ? Math.min(100, Math.max(0, Math.round((totalReasoning / maxReasoning) * 100)))
                : 0;

        const cash =
            typeof gs.cash === "number" && Number.isFinite(gs.cash)
                ? gs.cash
                : INITIAL_FUNDS_VAL;
        const roundHoldings =
            gs.roundHoldings && typeof gs.roundHoldings === "object"
                ? (gs.roundHoldings as Record<string, Record<string, unknown>>)
                : {};
        const sectorPrices =
            gs.sectorPrices && typeof gs.sectorPrices === "object"
                ? (gs.sectorPrices as Record<string, unknown>)
                : {};

        let holdingsValue = 0;
        const currentHoldings: Record<string, { units: number; price: number; value: number }> = {};
        for (const [sid, rawH] of Object.entries(roundHoldings)) {
            const units = Number(rawH?.units ?? 0);
            if (!Number.isFinite(units) || units <= 0) continue;
            const price = Number(sectorPrices[sid] ?? rawH?.price ?? 0);
            const val = units * (Number.isFinite(price) ? price : 0);
            holdingsValue += val;
            currentHoldings[sid] = {
                units,
                price: Number.isFinite(price) ? price : 0,
                value: val,
            };
        }

        const portfolioValue = cash + holdingsValue;
        const totalProfit = portfolioValue - INITIAL_FUNDS_VAL;
        const returnPercentage = Number(
            (((portfolioValue - INITIAL_FUNDS_VAL) / INITIAL_FUNDS_VAL) * 100).toFixed(2),
        );

        const rawRoundHistory =
            gs.roundHistory && typeof gs.roundHistory === "object"
                ? (gs.roundHistory as Record<string, Record<string, unknown>>)
                : {};
        const rawCalls =
            gs.calls && typeof gs.calls === "object"
                ? (gs.calls as Record<string, Record<string, { direction?: string; effect?: string }>>)
                : {};
        const rawSittingOut =
            gs.sittingOut && typeof gs.sittingOut === "object"
                ? (gs.sittingOut as Record<string, string>)
                : {};

        const ROUND_NEWS_IDS: Record<string, string[]> = {
            "1": ["N1", "N2", "N3", "N4", "N5"],
            "2": ["N6", "N7", "N8", "N9", "N10"],
            "3": ["N11", "N12", "N13", "N14", "N15"],
            "4": ["N16", "N17", "N18", "N19", "N20"],
            "5": ["N21", "N22", "N23", "N24", "N25"],
        };

        const roundCols = roundColsBySessionId.get(sess.id);
        const colByRoundKey: Record<string, unknown> = {
            "1": roundCols?.round1Data,
            "2": roundCols?.round2Data,
            "3": roundCols?.round3Data,
            wildcard: roundCols?.wildcardData,
            "4": roundCols?.round4Data,
            "5": roundCols?.round5Data,
        };

        const roundOrder = ["1", "2", "3", "wildcard", "4", "5"];
        const rounds: unknown[] = [];
        for (const key of roundOrder) {
            const roundEntry = colByRoundKey[key] ?? rawRoundHistory[key];
            if (roundEntry && typeof roundEntry === "object") {
                rounds.push(roundEntry);
            } else if (
                key === "wildcard" &&
                rawRoundHistory["3"] &&
                (rawRoundHistory["4"] || gs.wildcardStatus === "completed")
            ) {
                const r3 = rawRoundHistory["3"] as {
                    cashAfter?: number | null;
                    holdingsAfter?: Record<string, { units: number; priceAfter: number; value: number }>;
                };
                const r4 = rawRoundHistory["4"] as
                    | {
                          trades?: Array<{ sectorId: string; unitPrice: number }>;
                      }
                    | undefined;
                const r4PriceBySector = new Map<string, number>();
                for (const t of r4?.trades ?? []) {
                    if (t?.sectorId && Number.isFinite(t.unitPrice)) {
                        r4PriceBySector.set(t.sectorId, t.unitPrice);
                    }
                }
                const holdings3 = r3.holdingsAfter || {};
                const wildcardTrades: Array<Record<string, unknown>> = [];
                const holdingsAfterWildcard: Record<string, { units: number; priceAfter: number; value: number }> = {};
                let totalHoldingsValueAfter = 0;
                let wildcardProfit = 0;

                for (const [sid, h3] of Object.entries(holdings3)) {
                    if (!h3 || h3.units <= 0) continue;
                    const priceBefore = h3.priceAfter;
                    const priceAfter = r4PriceBySector.get(sid) ?? priceBefore;
                    const movePct =
                        priceBefore > 0
                            ? Number((((priceAfter - priceBefore) / priceBefore) * 100).toFixed(2))
                            : 0;
                    const profit = h3.units * (priceAfter - priceBefore);
                    const valueAfter = h3.units * priceAfter;
                    wildcardProfit += profit;
                    totalHoldingsValueAfter += valueAfter;
                    holdingsAfterWildcard[sid] = {
                        units: h3.units,
                        priceAfter,
                        value: valueAfter,
                    };
                    wildcardTrades.push({
                        sectorId: sid,
                        action: "buy",
                        deltaUnits: 0,
                        unitsAfter: h3.units,
                        unitPrice: priceBefore,
                        totalInvested: 0,
                        movePct,
                        profit,
                    });
                }

                const cashAfter3 = typeof r3.cashAfter === "number" ? r3.cashAfter : null;
                rounds.push({
                    round: "wildcard",
                    newsIds: ["N16"],
                    readingScore: 0,
                    reasoningScore: 0,
                    maxReadingScore: 0,
                    maxReasoningScore: 0,
                    logEntries: [
                        {
                            newsId: "N16",
                            headline:
                                "US imposes tariffs on trade on multiple countries with 50% tariffs on India and China at 30% and 25% on many other emerging market countries",
                            sittingOutReason: "Wildcard Event (Automatic)",
                            readingDelta: 0,
                            reasoningDelta: 0,
                            calls: [],
                        },
                    ],
                    trades: wildcardTrades,
                    totalInvested: 0,
                    roundProfit: wildcardProfit,
                    cashAfter: cashAfter3,
                    portfolioValueAfter: cashAfter3 !== null ? cashAfter3 + totalHoldingsValueAfter : null,
                    holdingsAfter: holdingsAfterWildcard,
                });
            } else if (roundScoresObj[key]) {
                const rs = roundScoresObj[key];
                const candidateNewsIds = ROUND_NEWS_IDS[key] ?? [];
                const logEntries = candidateNewsIds
                    .filter((nid) => Boolean(rawCalls[nid] || rawSittingOut[nid]))
                    .map((nid) => {
                        const nCalls = rawCalls[nid] || {};
                        const sitReason = rawSittingOut[nid] || null;
                        return {
                            newsId: nid,
                            headline: "",
                            sittingOutReason: sitReason,
                            readingDelta: 0,
                            reasoningDelta: 0,
                            calls: Object.entries(nCalls).map(([sectorId, call]) => ({
                                sectorId,
                                direction: call?.direction === "down" ? "down" : "up",
                                effect: call?.effect || "Direct Effect",
                                readingDelta: 0,
                                reasoningDelta: 0,
                            })),
                        };
                    });
                rounds.push({
                    round: key === "wildcard" ? "wildcard" : Number(key),
                    newsIds: candidateNewsIds.filter((nid) => Boolean(rawCalls[nid] || rawSittingOut[nid])),
                    readingScore: Number(rs.readingScore ?? 0),
                    reasoningScore: Number(rs.reasoningScore ?? 0),
                    maxReadingScore: Number(rs.maxUCscore ?? 0),
                    maxReasoningScore: Number(rs.maxReasoningScore ?? 0),
                    logEntries,
                    trades: [],
                    totalInvested: 0,
                    roundProfit: 0,
                    cashAfter: key === "5" ? cash : null,
                    portfolioValueAfter: key === "5" ? portfolioValue : null,
                    holdingsAfter:
                        key === "5"
                            ? Object.fromEntries(
                                  Object.entries(currentHoldings).map(([sid, h]) => [
                                      sid,
                                      { units: h.units, priceAfter: h.price, value: h.value },
                                  ]),
                              )
                            : {},
                });
            }
        }

        const metrics = computeGameResultMetrics(sess.gameState);
        const completed = sess.status === "completed" || t.status === "Completed";

        return {
            teamId: t.id,
            teamName: t.teamName,
            captainName: t.captainName,
            captainPhone: t.captainPhone,
            joined: true,
            completed,
            status: formatSessionStatusLabel(sess.status),
            archetype: metrics.archetype,
            finishedAt: sess.updatedAt.toISOString(),
            totalReading,
            maxReading: MAX_READING_VAL,
            readingPercentage,
            totalReasoning,
            maxReasoning,
            reasoningPercentage,
            cash,
            holdingsValue,
            portfolioValue,
            totalProfit,
            returnPercentage,
            currentHoldings,
            rounds,
        };
    });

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
        teams,
    };
}
