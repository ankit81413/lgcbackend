import { createServer } from "node:http";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { ensureAdminSeeded } from "./lib/prisma.js";
const bootstrap = async () => {
    await ensureAdminSeeded();
    const httpServer = createServer(app);
    httpServer.listen(env.port, () => {
        console.log(`LGC API running on http://localhost:${env.port}`);
    });
};
bootstrap().catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
});
//# sourceMappingURL=server.js.map