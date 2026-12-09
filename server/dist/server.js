"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_http_1 = require("node:http");
const app_js_1 = require("./app.js");
const env_js_1 = require("./config/env.js");
const bootstrap = async () => {
    const httpServer = (0, node_http_1.createServer)(app_js_1.app);
    httpServer.listen(env_js_1.env.port, () => {
        console.log(`KIKA API running on http://localhost:${env_js_1.env.port}`);
    });
};
bootstrap().catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
});
//# sourceMappingURL=server.js.map