import dotenv from "dotenv";
dotenv.config();

const required = (value: string | undefined, key: string): string => {
    if (!value || !value.trim()) {
        throw new Error(`Missing required environment variable: ${key}`);
    }
    return value;
};

const toNumber = (value: string | undefined, fallback: number): number => {
    if (!value) {
        return fallback;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const toOriginList = (...values: Array<string | undefined>): string[] =>
    Array.from(
        new Set(
            values
                .flatMap((value) => value?.split(",") ?? [])
                .map((origin) => origin.trim())
                .filter(Boolean),
        ),
    );

const clientOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";
const userClientOrigin = process.env.USER_CLIENT_ORIGIN ?? "http://localhost:8443";

export const env = {
    nodeEnv: process.env.NODE_ENV ?? "development",
    port: toNumber(process.env.PORT, 5000),
    databaseUrl: required(process.env.DATABASE_URL, "DATABASE_URL"),
    jwtSecret: process.env.JWT_SECRET ?? "lgc-fund-manager-dev-jwt-secret",
    adminName: process.env.ADMIN_NAME ?? "Little Grey Cells",
    adminPhone: process.env.ADMIN_PHONE ?? "9999999999",
    adminEmail: process.env.ADMIN_EMAIL ?? "admin@littlegreycellsgames.com",
    adminPassword: process.env.ADMIN_PASSWORD ?? "Admin@12345",
    scheduledGameEntryWindowMinutes: Math.max(
        1,
        toNumber(process.env.SCHEDULED_GAME_ENTRY_WINDOW_MINUTES, 15),
    ),
    scheduledGameDurationMinutes: Math.max(
        1,
        toNumber(process.env.SCHEDULED_GAME_DURATION_MINUTES, 120),
    ),
    corsOrigins: toOriginList(
        clientOrigin,
        userClientOrigin,
        process.env.ADDITIONAL_CORS_ORIGINS,
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8443",
        "http://127.0.0.1:8443",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ),
};

export const isProduction = env.nodeEnv === "production";
