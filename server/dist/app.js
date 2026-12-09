"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
const express_1 = __importDefault(require("express"));
const node_process_1 = require("node:process");
exports.app = (0, express_1.default)();
const cors_1 = __importDefault(require("cors"));
const index_js_1 = __importDefault(require("./routes/index.js"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
exports.app.use(express_1.default.json({ limit: "2mb" }));
exports.app.use(express_1.default.urlencoded({ extended: true }));
exports.app.use((0, cookie_parser_1.default)());
exports.app.use((0, cors_1.default)({
    origin: node_process_1.env.corsOrigins,
    credentials: true,
}));
exports.app.get("/", (_req, res) => {
    res.status(200).json({
        success: true,
        message: "KIKA API is running",
        apiBasePath: "/api/v1",
        healthCheck: "/api/v1/health",
    });
});
exports.app.use("/api/v1", index_js_1.default);
//# sourceMappingURL=app.js.map