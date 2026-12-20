import User from "../models/user.model.js";
import { mail, safe } from "./accountEmails.js";

const clientUrl = () => process.env.CLIENT_URL || "http://localhost:5173";
const quote = (text) => `"${text.length > 600 ? `${text.slice(0, 600)}...` : text}"`;

// customer: "we've got your message"
export const sendTicketReceived = safe("Ticket received", async (ticket, user) => {
	await mail({
		from: "noreply",
		to: user.email,
		subject: `We've received your message (#${ticket.ticketNo})`,
		title: "We've got your message",
		paragraphs: [
			`Hi ${user.name},`,
			`Thanks for contacting Wardrobe. Your request "${ticket.subject}" is ticket #${ticket.ticketNo}. We usually reply within 1-2 days and will email you when we do.`,
			"To add details or reply, use the Help & Support page in your account.",
		],
		button: { label: "Open Help & Support", url: `${clientUrl()}/support` },
	});
});

// admins: new ticket, or the customer replied on an existing one
export const notifyAdminsAboutTicket = safe("Ticket admin alert", async (ticket, user, text, isNew) => {
	const admins = await User.find({ role: "admin" }).select("email").lean();
	for (const admin of admins) {
		await mail({
			from: "orders",
			to: admin.email,
			subject: isNew ? `New support ticket #${ticket.ticketNo}: ${ticket.subject}` : `New reply on ticket #${ticket.ticketNo}`,
			title: isNew ? "New support ticket" : "Customer replied",
			paragraphs: [`From: ${user.name} (${user.email})`, `Subject: ${ticket.subject}`, quote(text)],
			button: { label: "Open Support in the dashboard", url: `${clientUrl()}/secret-dashboard` },
		});
	}
});

// customer: the store replied
export const sendTicketReply = safe("Ticket reply", async (ticket, user, text) => {
	await mail({
		from: "noreply",
		to: user.email,
		subject: `Re: ${ticket.subject} (#${ticket.ticketNo})`,
		title: "We've replied to your message",
		paragraphs: [`Hi ${user.name},`, text, "To reply, please use the Help & Support page in your account."],
		button: { label: "View the conversation", url: `${clientUrl()}/support` },
	});
});

// customer: the store closed the ticket
export const sendTicketClosed = safe("Ticket closed", async (ticket, user) => {
	await mail({
		from: "noreply",
		to: user.email,
		subject: `Your support ticket #${ticket.ticketNo} has been closed`,
		title: "Your ticket has been closed",
		paragraphs: [
			`Hi ${user.name},`,
			`We've closed your ticket "${ticket.subject}" (#${ticket.ticketNo}). We hope we were able to help!`,
			"If you still need help, you can send us a new message from the Help & Support page.",
		],
		button: { label: "Open Help & Support", url: `${clientUrl()}/support` },
	});
});