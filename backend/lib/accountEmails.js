import User from "../models/user.model.js";
import Product from "../models/product.model.js";
import { sendMail } from "./mailer.js";
import { esc, money } from "./orderEmails.js";

const clientUrl = () => process.env.CLIENT_URL || "http://localhost:5173";

// one simple layout for every account email: heading, paragraphs, optional highlighted box + button
export const mail = async ({ from, to, subject, title, paragraphs, box, button, extraHtml = "", extraText = "" }) => {
	const text = [
		...paragraphs,
		box ? `\n${box}\n` : "",
		extraText,
		button ? `${button.label}: ${button.url}` : "",
		"",
		"- Team Wardrobe",
	]
		.filter((line) => line !== undefined)
		.join("\n");

	const html = `
		<div style="font-family:Arial,sans-serif;max-width:560px;color:#2b2118">
			<h2 style="margin:0 0 12px">${esc(title)}</h2>
			${paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
			${box ? `<p style="font-size:22px;font-weight:bold;letter-spacing:2px;background:#f6efe9;padding:12px 16px;display:inline-block">${esc(box)}</p>` : ""}
			${extraHtml}
			${button ? `<p><a href="${button.url}" style="display:inline-block;background:#3b2a20;color:#fff;padding:10px 18px;text-decoration:none">${esc(button.label)}</a></p>` : ""}
			<p style="color:#777;font-size:12px">- Team Wardrobe</p>
		</div>`;

	await sendMail({ from, to, subject, text, html });
};

// every email below is fire-and-forget: a mail problem is logged and never breaks the request
export const safe = (label, fn) => async (...args) => {
	try {
		await fn(...args);
	} catch (error) {
		console.log(`${label} email failed:`, error.message);
	}
};

const expiry = (date) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

// ---------- no-reply ----------

export const sendWelcomeEmail = safe("Welcome", async (user) => {
	const vendor = user.role === "vendor";
	await mail({
		from: "noreply",
		to: user.email,
		subject: vendor ? "Your Wardrobe seller account is ready" : "Welcome to Wardrobe!",
		title: vendor ? "Your seller account is ready" : `Welcome, ${user.name}!`,
		paragraphs: vendor
			? [`Hi ${user.name},`, "Thanks for joining Wardrobe as a seller. Add your first product from the Vendor Portal and start selling."]
			: [
					`Hi ${user.name},`,
					"Thanks for joining Wardrobe. Spend ₹2,000 or more on an order and you'll get a 10% off coupon for your next one.",
				],
		button: vendor
			? { label: "Open the Vendor Portal", url: `${clientUrl()}/vendor-dashboard` }
			: { label: "Start shopping", url: clientUrl() },
	});
});

export const sendPasswordChangedEmail = safe("Password changed", async (user) => {
	await mail({
		from: "noreply",
		to: user.email,
		subject: "Your Wardrobe password was changed",
		title: "Your password was changed",
		paragraphs: [
			`Hi ${user.name},`,
			`The password for your Wardrobe account (${user.email}) was just changed.`,
			"If this was you, no action is needed. If it wasn't, reset your password right away.",
		],
		button: { label: "Reset my password", url: `${clientUrl()}/forgot-password` },
	});
});

export const sendRewardCouponEmail = safe("Reward coupon", async (userId, coupon) => {
	const user = await User.findById(userId).select("name email").lean();
	if (!user?.email) return;
	await mail({
		from: "noreply",
		to: user.email,
		subject: `You've earned ${coupon.discountPercentage}% off your next order`,
		title: "You've earned a reward!",
		paragraphs: [
			`Hi ${user.name},`,
			`Thanks for your order. Here's ${coupon.discountPercentage}% off your next one - enter this code at checkout before ${expiry(coupon.expirationDate)}:`,
		],
		box: coupon.code,
		button: { label: "Shop now", url: clientUrl() },
	});
});

// only for coupons assigned to selected customers; general coupons aren't emailed to everyone
export const sendCouponAssignedEmails = safe("Coupon assigned", async (coupon) => {
	if (!coupon.userIds?.length) return;
	const users = await User.find({ _id: { $in: coupon.userIds } }).select("name email").lean();
	for (const user of users) {
		await mail({
			from: "noreply",
			to: user.email,
			subject: `A ${coupon.discountPercentage}% off coupon just for you`,
			title: "You've got a coupon!",
			paragraphs: [
				`Hi ${user.name},`,
				`Here's ${coupon.discountPercentage}% off your next order. Use this code at checkout before ${expiry(coupon.expirationDate)}:`,
			],
			box: coupon.code,
			button: { label: "Shop now", url: clientUrl() },
		});
	}
});

// itemised receipt sent after payment succeeds; prices are the store's INR prices, plus what was actually charged
export const sendInvoiceEmail = safe("Invoice", async (order, couponCode) => {
	const user = await User.findById(order.user).select("name email").lean();
	if (!user?.email) return;

	const products = await Product.find({ _id: { $in: order.products.map((l) => l.product) } })
		.select("name")
		.lean();
	const names = new Map(products.map((p) => [String(p._id), p.name]));
	const lines = order.products.map((l) => ({
		name: names.get(String(l.product)) || "Item",
		qty: l.quantity,
		price: l.price,
		total: l.price * l.quantity,
	}));

	const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
	const total = order.totalAmount ?? subtotal;
	const discount = Math.max(0, subtotal - total);
	const currency = order.currency || "INR";
	const charged = currency !== "INR" ? `${money(order.paidAmount, currency)} (charged in ${currency})` : null;
	const orderNo = String(order._id).slice(-8).toUpperCase();
	const date = new Date(order.createdAt || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
	const a = order.shippingAddress;
	const address = a ? [a.name, a.line1, a.line2, `${a.city || ""} ${a.postalCode || ""}`.trim(), a.state, a.country].filter(Boolean) : [];

	const cell = "padding:6px 8px;border-bottom:1px solid #eee";
	const extraHtml = `
		<table style="width:100%;border-collapse:collapse;font-size:14px;margin:8px 0">
			<tr style="text-align:left;background:#f6efe9"><th style="${cell}">Item</th><th style="${cell}">Qty</th><th style="${cell}">Price</th><th style="${cell};text-align:right">Total</th></tr>
			${lines
				.map(
					(l) =>
						`<tr><td style="${cell}">${esc(l.name)}</td><td style="${cell}">${l.qty}</td><td style="${cell}">${money(l.price, "INR")}</td><td style="${cell};text-align:right">${money(l.total, "INR")}</td></tr>`,
				)
				.join("")}
			<tr><td colspan="3" style="${cell}">Subtotal</td><td style="${cell};text-align:right">${money(subtotal, "INR")}</td></tr>
			${discount > 0 ? `<tr><td colspan="3" style="${cell}">Coupon${couponCode ? ` (${esc(couponCode)})` : ""}</td><td style="${cell};text-align:right">-${money(discount, "INR")}</td></tr>` : ""}
			<tr><td colspan="3" style="${cell};font-weight:bold">Total</td><td style="${cell};text-align:right;font-weight:bold">${money(total, "INR")}</td></tr>
		</table>
		${charged ? `<p>Amount charged: ${esc(charged)}</p>` : ""}
		${address.length ? `<p style="margin-top:12px"><strong>Ship to</strong><br>${address.map(esc).join("<br>")}</p>` : ""}`;

	const extraText = [
		...lines.map((l) => `${l.name} x ${l.qty} @ ${money(l.price, "INR")} = ${money(l.total, "INR")}`),
		`Subtotal: ${money(subtotal, "INR")}`,
		discount > 0 ? `Coupon${couponCode ? ` (${couponCode})` : ""}: -${money(discount, "INR")}` : "",
		`Total: ${money(total, "INR")}`,
		charged ? `Amount charged: ${charged}` : "",
		address.length ? `\nShip to:\n${address.join("\n")}` : "",
	]
		.filter(Boolean)
		.join("\n");

	await mail({
		from: "noreply",
		to: user.email,
		subject: `Receipt for order #${orderNo}`,
		title: `Receipt - Order #${orderNo}`,
		paragraphs: [`Hi ${user.name},`, `Here's your receipt for the order you placed on ${date}. Payment received - thank you!`],
		extraHtml,
		extraText,
		button: { label: "View your orders", url: `${clientUrl()}/orders` },
	});
});

// ---------- official ----------

export const sendAccountDeletedEmail = safe("Account deleted", async (user) => {
	const vendor = user.role === "vendor";
	await mail({
		from: "orders",
		to: user.email,
		subject: "Your Wardrobe account has been deleted",
		title: "Your account has been deleted",
		paragraphs: vendor
			? [
					`Hi ${user.name},`,
					`Your Wardrobe seller account (${user.email}) has been deleted.`,
					"If you have pending orders or questions about your sales, just reply to this email.",
				]
			: [
					`Hi ${user.name},`,
					`Your Wardrobe account (${user.email}) has been deleted, along with your cart, wishlist and coupons.`,
					"If you have open orders or any questions, just reply to this email. We're sorry to see you go!",
				],
	});
});