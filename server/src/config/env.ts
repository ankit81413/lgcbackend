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

const toBoolean = (value: string | undefined, fallback = false): boolean => {
    if (!value) {
        return fallback;
    }
    return value.trim().toLowerCase() === "true";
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

const clientOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:8443";
const userClientOrigin = process.env.USER_CLIENT_ORIGIN ?? "http://localhost:3000";


export const env = {

    nodeEnv: process.env.NODE_ENV ?? "development",
    port: toNumber(process.env.PORT, 3000),


    corsOrigins: toOriginList(
        clientOrigin,
        userClientOrigin,
        process.env.ADDITIONAL_CORS_ORIGINS,
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://10.123.211.119:3000",
    ),
}


export const isProduction = env.nodeEnv === "production";
