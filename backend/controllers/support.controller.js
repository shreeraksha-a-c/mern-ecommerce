import crypto from "crypto";
import mongoose from "mongoose";
import SupportTicket from "../models/supportTicket.model.js";
import Order from "../models/order.model.js";
import { sendTicketReceived, notifyAdminsAboutTicket, sendTicketReply, sendTicketClosed } from "../lib/supportEmails.js";

const TOPICS = ["order", "payment", "return", "account", "other"];
const newTicketNo = () => `T-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
const cleanText = (value, max) => String(value || "").trim().slice(0, max);

// POST /api/support  body: { topic, subject, message, orderId? }  (any logged-in user)
export const createTicket = async (req, res) => {
	try {
		const topic = TOPICS.includes(req.body.topic) ? req.body.topic : "other";
		const subject = cleanText(req.body.subject, 150);
		const message = cleanText(req.body.message, 4000);
		if (!subject || !message) return res.status(400).json({ message: "Subject and message are required" });

		let order;
		if (req.body.orderId) {
			if (!mongoose.isValidObjectId(req.body.orderId)) return res.status(400).json({ message: "Invalid order" });
			order = await Order.findOne({ _id: req.body.orderId, user: req.user._id }).select("_id");
			if (!order) return res.status(400).json({ message: "That order isn't yours" });
		}

		const ticket = await SupportTicket.create({
			ticketNo: newTicketNo(),
			user: req.user._id,
			topic,
			subject,
			order: order?._id,
			messages: [{ from: "customer", author: req.user._id, text: message }],
		});

		sendTicketReceived(ticket, req.user);
		notifyAdminsAboutTicket(ticket, req.user, message, true);
		res.status(201).json(ticket);
	} catch (error) {
		console.log("Error in createTicket controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/support/my
export const getMyTickets = async (req, res) => {
	try {
		const tickets = await SupportTicket.find({ user: req.user._id }).sort({ updatedAt: -1 }).lean();
		res.json(tickets);
	} catch (error) {
		console.log("Error in getMyTickets controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// POST /api/support/:id/reply  body: { message }  (the ticket's owner)
export const replyToMyTicket = async (req, res) => {
	try {
		const message = cleanText(req.body.message, 4000);
		if (!message) return res.status(400).json({ message: "Message is required" });
		if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid ticket" });

		const ticket = await SupportTicket.findOne({ _id: req.params.id, user: req.user._id });
		if (!ticket) return res.status(404).json({ message: "Ticket not found" });
		if (ticket.status === "closed") return res.status(400).json({ message: "This ticket is closed - please open a new one" });

		ticket.messages.push({ from: "customer", author: req.user._id, text: message });
		ticket.status = "open"; // back in the store's queue
		await ticket.save();

		notifyAdminsAboutTicket(ticket, req.user, message, false);
		res.json(ticket);
	} catch (error) {
		console.log("Error in replyToMyTicket controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/support?status=open|answered|closed  (admin)
export const getAllTickets = async (req, res) => {
	try {
		const filter = ["open", "answered", "closed"].includes(req.query.status) ? { status: req.query.status } : {};
		const tickets = await SupportTicket.find(filter)
			.populate("user", "name email role")
			.sort({ updatedAt: -1 })
			.lean();
		const openCount = await SupportTicket.countDocuments({ status: "open" });
		res.json({ tickets, openCount });
	} catch (error) {
		console.log("Error in getAllTickets controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// POST /api/support/:id/admin-reply  body: { message }  (admin)
export const adminReply = async (req, res) => {
	try {
		const message = cleanText(req.body.message, 4000);
		if (!message) return res.status(400).json({ message: "Message is required" });
		if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid ticket" });

		const ticket = await SupportTicket.findById(req.params.id).populate("user", "name email role");
		if (!ticket) return res.status(404).json({ message: "Ticket not found" });

		ticket.messages.push({ from: "admin", author: req.user._id, text: message });
		ticket.status = "answered";
		await ticket.save();

		if (ticket.user) sendTicketReply(ticket, ticket.user, message);
		res.json(ticket);
	} catch (error) {
		console.log("Error in adminReply controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// PATCH /api/support/:id/status  body: { status: "closed" | "open" }  (admin)
export const setTicketStatus = async (req, res) => {
	try {
		const { status } = req.body;
		if (!["open", "closed"].includes(status)) return res.status(400).json({ message: "Status must be open or closed" });
		if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid ticket" });

		const ticket = await SupportTicket.findById(req.params.id).populate("user", "name email role");
		if (!ticket) return res.status(404).json({ message: "Ticket not found" });

		const justClosed = status === "closed" && ticket.status !== "closed";
		ticket.status = status;
		await ticket.save();

		if (justClosed && ticket.user) sendTicketClosed(ticket, ticket.user);
		res.json(ticket);
	} catch (error) {
		console.log("Error in setTicketStatus controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};