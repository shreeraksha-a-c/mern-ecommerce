// Demo orders for the trend engine. Run from the project root:
//   node backend/seedOrders.js          -> adds demo orders over the last 14 days
//   node backend/seedOrders.js --clear  -> removes ONLY the demo orders
import mongoose from "mongoose";
import dotenv from "dotenv";
import Product from "./models/product.model.js";
import User from "./models/user.model.js";
import Order from "./models/order.model.js";

dotenv.config();

const DAY = 24 * 60 * 60 * 1000;

// units sold per day: first 7 numbers = the week before (13..7 days ago), last 7 = this week (6..0 days ago)
const PATTERNS = [
	{ label: "trending", units: [0, 1, 0, 0, 0, 1, 0, /* this week */ 1, 2, 1, 2, 1, 2, 1] },
	{ label: "trending", units: [0, 0, 1, 0, 0, 0, 0, /* this week */ 0, 1, 1, 2, 0, 1, 2] },
	{ label: "steady bestseller", units: [2, 2, 2, 2, 2, 2, 2, /* this week */ 2, 2, 2, 2, 2, 2, 2] },
	{ label: "steady bestseller", units: [1, 2, 1, 2, 1, 2, 1, /* this week */ 1, 2, 1, 2, 1, 2, 1] },
	{ label: "dropping", units: [2, 3, 2, 2, 3, 2, 2, /* this week */ 1, 0, 0, 1, 0, 0, 0] },
	{ label: "slow", units: [0, 1, 0, 0, 0, 0, 0, /* this week */ 0, 0, 1, 0, 0, 0, 0] },
];

const clear = async () => {
	const { deletedCount } = await Order.collection.deleteMany({ isDemo: true });
	console.log(`Removed ${deletedCount} demo orders`);
};

const seed = async () => {
	const products = await Product.find({ stock: { $gt: 0 } }).sort({ createdAt: 1 }).limit(PATTERNS.length).lean();
	if (products.length < PATTERNS.length) {
		throw new Error(`Need at least ${PATTERNS.length} products in stock, found ${products.length}`);
	}

	const customer = (await User.findOne({ role: "customer" }).lean()) || (await User.findOne().lean());
	if (!customer) throw new Error("Need at least one user to place the demo orders");

	await clear(); // re-running replaces the old demo orders instead of doubling them

	const now = Date.now();
	const orders = [];

	PATTERNS.forEach((pattern, i) => {
		const product = products[i];
		pattern.units.forEach((qty, dayIndex) => {
			if (qty === 0) return;
			const daysAgo = 13 - dayIndex;
			const createdAt = new Date(now - daysAgo * DAY - 2 * 60 * 60 * 1000); // 2h earlier than "now" on that day
			orders.push({
				user: customer._id,
				products: [{ _id: new mongoose.Types.ObjectId(), product: product._id, quantity: qty, price: product.price, vendor: product.vendor }],
				shippingAddress: { name: customer.name, line1: "Demo street 1", city: "Manipal", state: "Karnataka", postalCode: "576104", country: "IN" },
				totalAmount: product.price * qty,
				currency: "INR",
				paidAmount: product.price * qty,
				stripeSessionId: `demo_${product._id}_${dayIndex}`,
				status: daysAgo > 5 ? "delivered" : "processing",
				isDemo: true, // not in the schema on purpose: only used by --clear
				createdAt,
				updatedAt: createdAt,
			});
		});
		const total = pattern.units.reduce((a, b) => a + b, 0);
		console.log(`${pattern.label.padEnd(18)} ${product.name} (${total} units)`);
	});

	// raw driver insert so Mongoose doesn't overwrite createdAt with "now"
	await Order.collection.insertMany(orders);
	console.log(`Inserted ${orders.length} demo orders`);
};

const run = async () => {
	try {
		await mongoose.connect(process.env.MONGO_URI);
		if (process.argv.includes("--clear")) await clear();
		else await seed();
	} catch (error) {
		console.error("Seed failed:", error.message);
		process.exitCode = 1;
	} finally {
		await mongoose.disconnect();
	}
};

run();