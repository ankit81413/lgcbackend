"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isProduction = exports.env = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const required = (value, key) => {
    if (!value || !value.trim()) {
        throw new Error(`Missing required environment variable: ${key}`);
    }
    return value;
};
const toNumber = (value, fallback) => {
    if (!value) {
        return fallback;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};
const toBoolean = (value, fallback = false) => {
    if (!value) {
        return fallback;
    }
    return value.trim().toLowerCase() === "true";
};
const toOriginList = (...values) => Array.from(new Set(values
    .flatMap((value) => value?.split(",") ?? [])
    .map((origin) => origin.trim())
    .filter(Boolean)));
const clientOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:8443";
const userClientOrigin = process.env.USER_CLIENT_ORIGIN ?? "http://localhost:3000";
exports.env = {
    nodeEnv: process.env.NODE_ENV ?? "development",
    port: toNumber(process.env.PORT, 3000),
    corsOrigins: toOriginList(clientOrigin, userClientOrigin, process.env.ADDITIONAL_CORS_ORIGINS, "http://localhost:5173", "http://127.0.0.1:5173", "http://10.123.211.119:3000"),
};
exports.isProduction = exports.env.nodeEnv === "production";
//# sourceMappingURL=env.js.map