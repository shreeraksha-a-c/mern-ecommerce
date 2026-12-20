import cron from "node-cron";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import User from "../models/user.model.js";
import { mail, safe } from "./accountEmails.js";
import { esc, money } from "./orderEmails.js";

const clientUrl = () => process.env.CLIENT_URL || "http://localhost:5173";
const DAY = 24 * 60 * 60 * 1000;
const LOW_STOCK = 5;
const STUCK_DAYS = 3;
const CLOSED = ["cancelled", "refunded"];
const orderNo = (o) => String(o._id).slice(-8).toUpperCase();

const adminEmails = async () => (await User.find({ role: "admin" }).select("email").lean()).map((u) => u.email);

// small HTML list helper for the summary emails
const list = (title, rows) =>
	rows.length ? `<p style="margin:14px 0 4px"><strong>${esc(title)}</strong></p><ul style="margin:0;padding-left:18px">${rows.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : "";
const listText = (title, rows) => (rows.length ? `\n${title}\n${rows.map((r) => `- ${r}`).join("\n")}` : "");

// top products by units in a set of order lines
const topProducts = async (match, limit = 3) => {
	const top = await Order.aggregate([
		{ $match: match },
		{ $unwind: "$products" },
		...(match["products.vendor"] ? [{ $match: { "products.vendor": match["products.vendor"] } }] : []),
		{ $group: { _id: "$products.product", units: { $sum: "$products.quantity" } } },
		{ $sort: { units: -1 } },
		{ $limit: limit },
	]);
	const names = new Map((await Product.find({ _id: { $in: top.map((t) => t._id) } }).select("name").lean()).map((p) => [String(p._id), p.name]));
	return top.map((t) => `${names.get(String(t._id)) || "Deleted product"} - ${t.units} sold`);
};

// ---------- admin: daily store summary (official) ----------
export const dailyStoreSummary = safe("Daily summary", async () => {
	const to = await adminEmails();
	if (!to.length) return;
	const since = new Date(Date.now() - DAY);

	const [newOrders, closed, newCustomers, lowStock, outOfStock] = await Promise.all([
		Order.find({ createdAt: { $gte: since } }).select("totalAmount status").lean(),
		Order.countDocuments({ status: { $in: CLOSED }, updatedAt: { $gte: since } }),
		User.countDocuments({ role: "customer", createdAt: { $gte: since } }),
		Product.countDocuments({ stock: { $gt: 0, $lte: LOW_STOCK } }),
		Product.countDocuments({ stock: 0 }),
	]);
	const revenue = newOrders.filter((o) => !CLOSED.includes(o.status)).reduce((s, o) => s + (o.totalAmount || 0), 0);
	const top = await topProducts({ createdAt: { $gte: since }, status: { $nin: CLOSED } });

	const stats = [
		`Orders: ${newOrders.length}`,
		`Revenue: ${money(revenue, "INR")}`,
		`Cancelled / refunded: ${closed}`,
		`New customers: ${newCustomers}`,
		`Low stock (${LOW_STOCK} or fewer): ${lowStock}`,
		`Out of stock: ${outOfStock}`,
	];

	for (const email of to) {
		await mail({
			from: "orders",
			to: email,
			subject: `Wardrobe daily summary - ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`,
			title: "Your store in the last 24 hours",
			paragraphs: ["Here's how Wardrobe did since yesterday:"],
			extraHtml: list("Numbers", stats) + list("Top sellers", top),
			extraText: listText("Numbers", stats) + listText("Top sellers", top),
			button: { label: "Open the admin dashboard", url: `${clientUrl()}/secret-dashboard` },
		});
	}
});

// ---------- admin: orders stuck in "processing" (official), only sent when there are some ----------
export const stuckOrdersAlert = safe("Stuck orders alert", async () => {
	const stuck = await Order.find({ status: "processing", createdAt: { $lte: new Date(Date.now() - STUCK_DAYS * DAY) } })
		.select("createdAt totalAmount")
		.sort({ createdAt: 1 })
		.lean();
	if (!stuck.length) return;
	const to = await adminEmails();
	const rows = stuck.map(
		(o) => `#${orderNo(o)} - placed ${new Date(o.createdAt).toLocaleDateString("en-IN")} - ${money(o.totalAmount, "INR")}`,
	);
	for (const email of to) {
		await mail({
			from: "orders",
			to: email,
			subject: `Alert: ${stuck.length} order(s) still processing after ${STUCK_DAYS} days`,
			title: "Orders waiting too long",
			paragraphs: [`These orders have been in "processing" for more than ${STUCK_DAYS} days:`],
			extraHtml: list("Orders", rows),
			extraText: listText("Orders", rows),
			button: { label: "Open customer orders", url: `${clientUrl()}/secret-dashboard` },
		});
	}
});

// ---------- admin: instant alert when an order is cancelled or refunded (official) ----------
export const sendRefundAlert = safe("Refund alert", async (order, status) => {
	const to = await adminEmails();
	const amount = money(order.paidAmount ?? order.totalAmount, order.currency || "INR");
	for (const email of to) {
		await mail({
			from: "orders",
			to: email,
			subject: `Order #${orderNo(order)} ${status}`,
			title: `Order ${status}`,
			paragraphs: [
				`Order #${orderNo(order)} was ${status}.`,
				order.paymentIntentId ? `${amount} was refunded through Stripe and the stock was put back.` : "Stock was put back.",
			],
			button: { label: "Open customer orders", url: `${clientUrl()}/secret-dashboard` },
		});
	}
});

// ---------- customer: feedback request right after the "delivered" email (official) ----------
export const sendDeliveryFeedback = safe("Delivery feedback", async (order) => {
	// claim the order first, so it's only ever sent once (even if marked delivered again)
	const claimed = await Order.findOneAndUpdate(
		{ _id: order._id, feedbackRequestedAt: { $exists: false } },
		{ feedbackRequestedAt: new Date() },
	);
	if (!claimed) return;

	const user = await User.findById(order.user).select("name email").lean();
	if (!user?.email) return;

	await mail({
		from: "orders",
		to: user.email,
		subject: `How was your order #${orderNo(order)}?`,
		title: "How was your order?",
		paragraphs: [
			`Hi ${user.name},`,
			`Your order #${orderNo(order)} has been delivered. We'd love to know what you think - just reply to this email with your feedback.`,
		],
		button: { label: "View your orders", url: `${clientUrl()}/orders` },
	});
});

// ---------- vendor: weekly sales summary (no-reply) ----------
export const vendorWeeklySummary = safe("Vendor summary", async () => {
	const since = new Date(Date.now() - 7 * DAY);
	const vendors = await User.find({ role: "vendor" }).select("name email").lean();

	for (const vendor of vendors) {
		const [sales] = await Order.aggregate([
			{ $match: { createdAt: { $gte: since }, status: { $nin: CLOSED } } },
			{ $unwind: "$products" },
			{ $match: { "products.vendor": vendor._id } },
			{
				$group: {
					_id: null,
					orders: { $addToSet: "$_id" },
					units: { $sum: "$products.quantity" },
					revenue: { $sum: { $multiply: ["$products.price", "$products.quantity"] } },
				},
			},
		]);
		const top = await topProducts({ createdAt: { $gte: since }, status: { $nin: CLOSED }, "products.vendor": vendor._id });
		const low = await Product.find({ vendor: vendor._id, stock: { $lte: LOW_STOCK } }).select("name stock").lean();

		const stats = [
			`Orders: ${sales?.orders.length || 0}`,
			`Units sold: ${sales?.units || 0}`,
			`Revenue: ${money(sales?.revenue || 0, "INR")}`,
		];
		const lowRows = low.map((p) => `${p.name} - ${p.stock === 0 ? "out of stock" : `${p.stock} left`}`);

		await mail({
			from: "noreply",
			to: vendor.email,
			subject: "Your Wardrobe sales this week",
			title: "Your week on Wardrobe",
			paragraphs: [`Hi ${vendor.name},`, "Here's how your products did in the last 7 days:"],
			extraHtml: list("Sales", stats) + list("Top sellers", top) + list("Running low", lowRows),
			extraText: listText("Sales", stats) + listText("Top sellers", top) + listText("Running low", lowRows),
			button: { label: "Open the Vendor Portal", url: `${clientUrl()}/vendor-dashboard` },
		});
	}
});

export const JOBS = { dailyStoreSummary, stuckOrdersAlert, vendorWeeklySummary };

// schedules (India time). Called once from server.js after the DB connects.
export const startJobs = () => {
	const tz = { timezone: "Asia/Kolkata" };
	cron.schedule("0 9 * * *", dailyStoreSummary, tz); // every day 9:00
	cron.schedule("5 9 * * *", stuckOrdersAlert, tz); // every day 9:05
	cron.schedule("0 10 * * 1", vendorWeeklySummary, tz); // Mondays 10:00
	console.log("Scheduled email jobs started");
};