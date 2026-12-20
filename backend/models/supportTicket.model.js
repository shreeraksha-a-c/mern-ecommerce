import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
	{
		from: { type: String, enum: ["customer", "admin"], required: true },
		author: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
		text: { type: String, required: true, trim: true, maxlength: 4000 },
	},
	{ timestamps: true }
);

const supportTicketSchema = new mongoose.Schema(
	{
		ticketNo: { type: String, required: true, unique: true }, // e.g. T-4F2A9C
		user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
		topic: { type: String, enum: ["order", "payment", "return", "account", "other"], default: "other" },
		subject: { type: String, required: true, trim: true, maxlength: 150 },
		order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" }, // optional
		// open = waiting for the store, answered = waiting for the customer, closed = done
		status: { type: String, enum: ["open", "answered", "closed"], default: "open" },
		messages: [messageSchema],
	},
	{ timestamps: true }
);

const SupportTicket = mongoose.model("SupportTicket", supportTicketSchema);

export default SupportTicket;