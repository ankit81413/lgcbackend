import { createServer } from "node:http";
import { app } from "./app.js";
import { env } from "./config/env.js";

const bootstrap = async () => {
    const httpServer = createServer(app);
    httpServer.listen(env.port, () => {
        console.log(`KIKA API running on http://localhost:${env.port}`);
    });
};

bootstrap().catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
});
