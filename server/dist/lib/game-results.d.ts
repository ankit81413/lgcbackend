export declare function computeGameResultMetrics(gameState: unknown): {
    readingPercentage: number;
    reasoningPercentage: number;
    returnPercentage: number;
    portfolioValue: number;
    archetype: "Amateur" | "Balanced" | "Chief Investment Officer" | "Conservative" | "Novice" | "Opportunist" | "Risk Averse" | "Speculator" | "The Over Thinker";
};
export declare function formatSessionStatusLabel(status: string): string;
export declare function computeScheduledGameStatus(startsAt: Date, teams: Array<{
    id: string;
    status: string;
}>, sessionByTeamId: Map<string, {
    status: string;
}>): "Scheduled" | "Live" | "Completed" | "Expired";
export declare function buildTeamGameResultDetail(gameId: string, organiserId?: string): Promise<{
    id: string;
    gameName: string;
    organiserName: string;
    room: string;
    date: string;
    teamsCount: number;
    status: "Completed" | "Expired" | "Live" | "Scheduled";
    bestMarketRead: {
        teamName: string;
        readingPercentage: number;
    } | null;
    moneyChampion: {
        teamName: string;
        returnPercentage: number;
    } | null;
    teams: ({
        teamId: string;
        teamName: string;
        captainName: string;
        joined: boolean;
        completed: boolean;
        status: string;
        readingPercentage: null;
        returnPercentage: null;
        archetype: null;
        finishedAt: null;
    } | {
        teamId: string;
        teamName: string;
        captainName: string;
        joined: boolean;
        completed: boolean;
        status: string;
        readingPercentage: number;
        returnPercentage: number;
        archetype: "Amateur" | "Balanced" | "Chief Investment Officer" | "Conservative" | "Novice" | "Opportunist" | "Risk Averse" | "Speculator" | "The Over Thinker";
        finishedAt: string;
    })[];
} | null>;
export declare function buildTeamGameDetailedReport(gameId: string, organiserId?: string): Promise<{
    id: string;
    gameName: string;
    organiserName: string;
    room: string;
    date: string;
    teamsCount: number;
    status: "Completed" | "Expired" | "Live" | "Scheduled";
    teams: ({
        teamId: string;
        teamName: string;
        captainName: string;
        captainPhone: string;
        joined: boolean;
        completed: boolean;
        status: string;
        finishedAt: null;
        totalReading: number;
        maxReading: number;
        readingPercentage: number;
        totalReasoning: number;
        maxReasoning: number;
        reasoningPercentage: number;
        cash: number;
        holdingsValue: number;
        portfolioValue: number;
        totalProfit: number;
        returnPercentage: number;
        currentHoldings: Record<string, {
            units: number;
            price: number;
            value: number;
        }>;
        rounds: unknown[];
        archetype?: never;
    } | {
        teamId: string;
        teamName: string;
        captainName: string;
        captainPhone: string;
        joined: boolean;
        completed: boolean;
        status: string;
        archetype: "Amateur" | "Balanced" | "Chief Investment Officer" | "Conservative" | "Novice" | "Opportunist" | "Risk Averse" | "Speculator" | "The Over Thinker";
        finishedAt: string;
        totalReading: number;
        maxReading: number;
        readingPercentage: number;
        totalReasoning: number;
        maxReasoning: number;
        reasoningPercentage: number;
        cash: number;
        holdingsValue: number;
        portfolioValue: number;
        totalProfit: number;
        returnPercentage: number;
        currentHoldings: Record<string, {
            units: number;
            price: number;
            value: number;
        }>;
        rounds: unknown[];
    })[];
} | null>;
//# sourceMappingURL=game-results.d.ts.map