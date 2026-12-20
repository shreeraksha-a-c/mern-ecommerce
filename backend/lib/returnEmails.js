import User from "../models/user.model.js";
import { mail, safe } from "./accountEmails.js";
import { money } from "./orderEmails.js";

const clientUrl = () => process.env.CLIENT_URL || "http://localhost:5173";
const orderNo = (o) => String(o._id).slice(-8).toUpperCase();

export const RETURN_REASON_LABELS = {
	damaged: "Item arrived damaged",
	wrong_item: "Received the wrong item",
	size_fit: "Size or fit isn't right",
	not_as_described: "Not as described",
	changed_mind: "Changed my mind",
	other: "Other",
};

// customer: "we've received your return request" + admins: "new return to review"
export const sendReturnRequested = safe("Return requested", async (order) => {
	const user = await User.findById(order.user).select("name email").lean();
	const rr = order.returnRequest;
	const reason = RETURN_REASON_LABELS[rr.reason] || rr.reason;
	const amount = money(order.paidAmount ?? order.totalAmount, order.currency || "INR");

	if (user?.email) {
		await mail({
			from: "orders",
			to: user.email,
			subject: `We've received your return request - Order #${orderNo(order)}`,
			title: "Return request received",
			paragraphs: [
				`Hi ${user.name},`,
				`We've received your request to return order #${orderNo(order)} (reason: ${reason}).`,
				`We'll review it within 1-2 days and email you. If it's approved, you'll get a full refund of ${amount}.`,
			],
			button: { label: "View your orders", url: `${clientUrl()}/orders` },
		});
	}

	const admins = await User.find({ role: "admin" }).select("email").lean();
	for (const admin of admins) {
		await mail({
			from: "orders",
			to: admin.email,
			subject: `Return requested for order #${orderNo(order)}`,
			title: "New return request",
			paragraphs: [
				`Customer: ${user ? `${user.name} (${user.email})` : "unknown"}`,
				`Reason: ${reason}`,
				rr.details ? `Details: "${rr.details}"` : "No extra details given.",
				"Approve or decline it in Customer Orders > Returns.",
			],
			button: { label: "Open the dashboard", url: `${clientUrl()}/secret-dashboard` },
		});
	}
});

// customer: return approved / declined
export const sendReturnDecision = safe("Return decision", async (order, approved) => {
	const user = await User.findById(order.user).select("name email").lean();
	if (!user?.email) return;
	const note = order.returnRequest?.adminNote;
	const amount = money(order.paidAmount ?? order.totalAmount, order.currency || "INR");

	await mail({
		from: "orders",
		to: user.email,
		subject: approved
			? `Your return for order #${orderNo(order)} was approved`
			: `Your return request for order #${orderNo(order)} was declined`,
		title: approved ? "Return approved" : "Return request declined",
		paragraphs: approved
			? [
					`Hi ${user.name},`,
					`Good news - your return for order #${orderNo(order)} was approved.`,
					order.paymentIntentId
						? `We've refunded ${amount} to your original payment method. It usually shows up within 5-10 business days.`
						: "Your order has been marked as refunded.",
					...(note ? [`Note from our team: ${note}`] : []),
				]
			: [
					`Hi ${user.name},`,
					`We're sorry, but we couldn't accept the return for order #${orderNo(order)}.`,
					`Reason: ${note}`,
					"If you have any questions, just reply to this email.",
				],
		button: { label: "View your orders", url: `${clientUrl()}/orders` },
	});
});