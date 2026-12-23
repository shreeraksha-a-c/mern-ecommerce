import express from "express";
import { protectRoute, vendorRoute } from "../middleware/auth.middleware.js";
import {
	acceptDiscount,
	getDiscountSuggestions,
	rejectDiscount,
	undoDecision,
} from "../controllers/discount.controller.js";

const router = express.Router();

// vendorRoute lets in vendors and admins; the controller limits vendors to their own products

router.get("/", protectRoute, vendorRoute, getDiscountSuggestions);
router.post("/decisions/:decisionId/undo", protectRoute, vendorRoute, undoDecision);
router.post("/:productId/accept", protectRoute, vendorRoute, acceptDiscount);
router.post("/:productId/reject", protectRoute, vendorRoute, rejectDiscount);

export default router;