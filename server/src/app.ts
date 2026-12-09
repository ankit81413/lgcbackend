import express from "express";
import { env } from "node:process";
export const app = express()
import cors from "cors";
import routes from "./routes/index.js";
import cookieParser from "cookie-parser";



app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());


app.use(
    cors({
        origin: env.corsOrigins,
        credentials: true,
    }),
);


app.get("/", (_req, res) => {
    res.status(200).json({
        success: true,
        message: "LGC API is running",
        apiBasePath: "/api/v1",
        healthCheck: "/api/v1/health",
    });
});

app.use("/api/v1", routes);