import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import routes from "./routes/index.js";
export const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors({
    origin: env.corsOrigins,
    credentials: true,
}));
app.get("/", (_req, res) => {
    res.status(200).json({
        success: true,
        message: "LGC API is running",
        apiBasePath: "/api/v1",
        healthCheck: "/api/v1/health",
    });
});
app.use("/api/v1", routes);
//# sourceMappingURL=app.js.map