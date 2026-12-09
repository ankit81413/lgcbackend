import { Router } from "express";

const router = Router();


router.get("/health", (_req, res) => {
    res.status(200).json({
        success: true,
        message: "LGC API is healthy",
        timestamp: new Date().toISOString(),
    });
});




export default router;