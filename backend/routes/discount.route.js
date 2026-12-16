import express from "express";
import { adminRoute, protectRoute } from "../middleware/auth.middleware.js";
import {
	acceptDiscount,
	getDiscountSuggestions,
	rejectDiscount,
	undoDecision,
} from "../controllers/discount.controller.js";

const router = express.Router();

router.get("/", protectRoute, adminRoute, getDiscountSuggestions);
router.post("/decisions/:decisionId/undo", protectRoute, adminRoute, undoDecision);
router.post("/:productId/accept", protectRoute, adminRoute, acceptDiscount);
router.post("/:productId/reject", protectRoute, adminRoute, rejectDiscount);

export default router;