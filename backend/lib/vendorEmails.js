import User from "../models/user.model.js";
import Product from "../models/product.model.js";
import { mail, safe } from "./accountEmails.js";
import { esc, money } from "./orderEmails.js";

const clientUrl = () => process.env.CLIENT_URL || "http://localhost:5173";
const vendorPortal = () => `${clientUrl()}/vendor-dashboard`;
const orderNo = (o) => String(o._id).slice(-8).toUpperCase();
export const LOW_STOCK = 5;

// { vendorId: [lines] } for the vendor-owned lines of an order (admin-owned lines have no vendor)
const linesByVendor = (order) => {
	const groups = {};
	for (const line of order.products) {
		if (!line.vendor) continue;
		(groups[String(line.vendor)] ||= []).push(line);
	}
	return groups;
};

const describeLines = async (lines) => {
	const products = await Product.find({ _id: { $in: lines.map((l) => l.product) } }).select("name").lean();
	const names = new Map(products.map((p) => [String(p._id), p.name]));
	return lines.map((l) => ({
		text: `${names.get(String(l.product)) || "Item"} x ${l.quantity} - ${money(l.price * l.quantity, "INR")}`,
		total: l.price * l.quantity,
	}));
};

const listHtml = (title, rows) =>
	`<p style="margin:14px 0 4px"><strong>${esc(title)}</strong></p><ul style="margin:0;padding-left:18px">${rows.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`;

// ---------- official: tell each vendor about their part of a new order ----------
export const notifyVendorsNewOrder = safe("Vendor new order", async (order) => {
	const a = order.shippingAddress;
	const address = a ? [a.name, a.line1, a.line2, `${a.city || ""} ${a.postalCode || ""}`.trim(), a.state, a.country].filter(Boolean) : [];

	for (const [vendorId, lines] of Object.entries(linesByVendor(order))) {
		const vendor = await User.findById(vendorId).select("name email").lean();
		if (!vendor?.email) continue;
		const items = await describeLines(lines);
		const total = items.reduce((s, i) => s + i.total, 0);

		await mail({
			from: "orders",
			to: vendor.email,
			subject: `New order #${orderNo(order)} - ${items.length} item(s) to ship`,
			title: "You have a new order!",
			paragraphs: [`Hi ${vendor.name},`, `A customer just ordered your products. Your share of this order is ${money(total, "INR")}.`],
			extraHtml:
				listHtml(`Order #${orderNo(order)}`, items.map((i) => i.text)) +
				(address.length ? listHtml("Ship to", address) : ""),
			extraText: [
				`Order #${orderNo(order)}`,
				...items.map((i) => `- ${i.text}`),
				address.length ? `\nShip to:\n${address.join("\n")}` : "",
			].join("\n"),
			button: { label: "Open the Vendor Portal", url: vendorPortal() },
		});
	}
});

// ---------- official: tell each vendor an order with their items was cancelled / refunded ----------
export const notifyVendorsOrderClosed = safe("Vendor order closed", async (order, status) => {
	for (const [vendorId, lines] of Object.entries(linesByVendor(order))) {
		const vendor = await User.findById(vendorId).select("name email").lean();
		if (!vendor?.email) continue;
		const items = await describeLines(lines);

		await mail({
			from: "orders",
			to: vendor.email,
			subject: `Order #${orderNo(order)} was ${status} - don't ship these items`,
			title: `Order ${status}`,
			paragraphs: [
				`Hi ${vendor.name},`,
				`Order #${orderNo(order)} was ${status}. If you haven't shipped your items yet, please don't. The stock has been added back to your products.`,
			],
			extraHtml: listHtml("Your items in this order", items.map((i) => i.text)),
			extraText: ["Your items in this order:", ...items.map((i) => `- ${i.text}`)].join("\n"),
			button: { label: "Open the Vendor Portal", url: vendorPortal() },
		});
	}
});

// ---------- no-reply: low stock, only when a product CROSSES the line (not on every sale) ----------
export const sendLowStockAlert = safe("Low stock", async (product, before, after) => {
	const wentLow = before > LOW_STOCK && after <= LOW_STOCK;
	const soldOut = before > 0 && after === 0;
	if (!product.vendor || (!wentLow && !soldOut)) return;

	const vendor = await User.findById(product.vendor).select("name email").lean();
	if (!vendor?.email) return;

	await mail({
		from: "noreply",
		to: vendor.email,
		subject: after === 0 ? `Sold out: ${product.name}` : `Low stock: ${product.name} (${after} left)`,
		title: after === 0 ? "A product just sold out" : "A product is running low",
		paragraphs: [
			`Hi ${vendor.name},`,
			after === 0
				? `${product.name} is now out of stock, so customers can't buy it. Restock it from the Vendor Portal.`
				: `${product.name} has only ${after} left in stock. Restock soon so you don't miss sales.`,
		],
		button: { label: "Update stock", url: vendorPortal() },
	});
});