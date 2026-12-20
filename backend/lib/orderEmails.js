import User from "../models/user.model.js";
import Product from "../models/product.model.js";
import { sendMail } from "./mailer.js";

export const esc = (s = "") =>
	String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const money = (amount, currency) => {
	try {
		return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR" }).format(amount);
	} catch {
		return `${currency} ${Number(amount).toFixed(2)}`;
	}
};

const COPY = {
	placed: { subject: "Order confirmed", line: "Thanks for shopping with us! We've received your order and it's being processed." },
	shipped: { subject: "Your order is on its way", line: "Good news - your order has been shipped." },
	delivered: { subject: "Your order has been delivered", line: "Your order has been delivered. We hope you love it!" },
	cancelled: { subject: "Your order has been cancelled", line: "Your order has been cancelled." },
	refunded: { subject: "Your refund has been issued", line: "We've issued a refund for your order." },
};

// Emails the customer about an order event. Never throws, so a mail problem can't break checkout or status updates.
// Call it without await: notifyOrder(order, "placed")
export const notifyOrder = async (order, event) => {
	try {
		const copy = COPY[event];
		if (!copy) return;

		const user = await User.findById(order.user).select("name email").lean();
		if (!user?.email) return;

		const products = await Product.find({ _id: { $in: order.products.map((l) => l.product) } })
			.select("name")
			.lean();
		const names = new Map(products.map((p) => [String(p._id), p.name]));
		const items = order.products.map((l) => `${names.get(String(l.product)) || "Item"} x ${l.quantity}`);

		const orderNo = String(order._id).slice(-8).toUpperCase();
		const amount = money(order.paidAmount ?? order.totalAmount, order.currency);
		const moneyLine =
			(event === "cancelled" || event === "refunded") && order.paymentIntentId
				? `A refund of ${amount} has been issued to your original payment method. It usually shows up within 5-10 business days.`
				: `Order total: ${amount}`;
        const reasonLine = event === "cancelled" && order.cancelReason ? `Reason from the seller: ${order.cancelReason}` : null;
		const link = `${process.env.CLIENT_URL || "http://localhost:5173"}/orders`;

		const text = [
			`Hi ${user.name},`,
			"",
			copy.line,
			"",
			`Order #${orderNo}`,
			...items.map((i) => `- ${i}`),
			"",
            ...(reasonLine ? [reasonLine, ""] : []),
			moneyLine,
			"",
			`View your orders: ${link}`,
			"",
			"- Team Wardrobe",
		].join("\n");

		const html = `
			<div style="font-family:Arial,sans-serif;max-width:520px;color:#2b2118">
				<h2 style="margin:0 0 12px">${esc(copy.subject)}</h2>
				<p>Hi ${esc(user.name)},</p>
				<p>${esc(copy.line)}</p>
				<p style="margin:16px 0 4px"><strong>Order #${orderNo}</strong></p>
				<ul style="margin:0 0 12px;padding-left:18px">${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
                ${reasonLine ? `<p>${esc(reasonLine)}</p>` : ""}
                <p>${esc(moneyLine)}</p>
				<p><a href="${link}" style="color:#7a4b5c">View your orders</a></p>
				<p style="color:#777;font-size:12px">- Team Wardrobe</p>
			</div>`;

		await sendMail({ from: "orders", to: user.email, subject: `${copy.subject} - Order #${orderNo}`, text, html });
	} catch (error) {
		console.log(`Order email (${event}) failed:`, error.message);
	}
};