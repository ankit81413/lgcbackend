import { Router } from "express";
import authRoutes from "./auth.routes.js";
import adminRoutes from "./admin.routes.js";
import organiserRoutes from "./organiser.routes.js";
import playerRoutes from "./player.routes.js";
const router = Router();
router.get("/health", (_req, res) => {
    res.status(200).json({
        success: true,
        message: "LGC API is healthy",
        timestamp: new Date().toISOString(),
    });
});
router.use("/auth", authRoutes);
router.use("/admin", adminRoutes);
router.use("/organiser", organiserRoutes);
router.use("/player", playerRoutes);
export default router;
//# sourceMappingURL=index.js.map