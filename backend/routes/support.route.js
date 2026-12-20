import express from "express";
import { protectRoute, adminRoute } from "../middleware/auth.middleware.js";
import {
	createTicket,
	getMyTickets,
	replyToMyTicket,
	getAllTickets,
	adminReply,
	setTicketStatus,
} from "../controllers/support.controller.js";

const router = express.Router();

// customers / vendors
router.post("/", protectRoute, createTicket);
router.get("/my", protectRoute, getMyTickets);
router.post("/:id/reply", protectRoute, replyToMyTicket);

// admin
router.get("/", protectRoute, adminRoute, getAllTickets);
router.post("/:id/admin-reply", protectRoute, adminRoute, adminReply);
router.patch("/:id/status", protectRoute, adminRoute, setTicketStatus);

export default router;