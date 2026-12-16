import mongoose from "mongoose";
import Product from "../models/product.model.js";
import DiscountDecision from "../models/discountDecision.model.js";
import { callAnalytics } from "../lib/analyticsService.js";
import { updateFeaturedProductsCache } from "./product.controller.js";

const SNOOZE_DAYS = 14; // a rejected suggestion stays hidden this long

const sendError = (res, where, error) => {
	console.log(`Error in ${where}`, error.message);
	if (error.code === 11000) {
		return res.status(409).json({ message: "This product already has an active decision. Undo it first." });
	}
	const fromEngine = Boolean(error.status); // errors from analyticsService carry an HTTP status
	res.status(error.status || 500).json({
		message: fromEngine ? "Discount Engine unavailable" : "Server error",
		error: error.message,
	});
};

// rejections older than their snooze stop hiding the suggestion
const expireOldRejections = (filter = {}) =>
	DiscountDecision.updateMany(
		{ ...filter, action: "rejected", status: "active", snoozeUntil: { $lte: new Date() } },
		{ status: "expired" }
	);

// the engine's current suggestion for one product; prices and % are never taken from the browser
const findSuggestion = async (productId) => {
	const { suggestions } = await callAnalytics("/discounts");
	return suggestions.find((s) => s.product._id === productId);
};

// checks shared by accept and reject; returns an error response or null
const checkCanDecide = async (productId) => {
	if (!mongoose.isValidObjectId(productId)) return { status: 400, message: "Invalid product id" };
	await expireOldRejections({ product: productId });
	if (await DiscountDecision.exists({ product: productId, status: "active" })) {
		return { status: 409, message: "This product already has an active decision. Undo it first." };
	}
	return null;
};

// GET /api/discounts  (admin)
// FSN summary, current suggestions (minus ones already decided), restock alerts and active decisions
export const getDiscountSuggestions = async (req, res) => {
	try {
		await expireOldRejections();
		const [fsn, discounts, decisions] = await Promise.all([
			callAnalytics("/fsn"),
			callAnalytics("/discounts"),
			DiscountDecision.find({ status: "active" })
				.populate("product", "name image price category")
				.populate("decidedBy", "name")
				.sort({ createdAt: -1 })
				.lean(),
		]);

		const decided = new Set(decisions.map((d) => String(d.product?._id ?? d.product)));
		const suggestions = discounts.suggestions.filter((s) => !decided.has(s.product._id));
		const count = (priority) => suggestions.filter((s) => s.priority === priority).length;

		res.json({
			fsn: fsn.summary,
			dead_stock: fsn.products.filter((p) => p.fsn === "non_moving").slice(0, 10),
			summary: {
				...discounts.summary,
				suggestions: suggestions.length,
				high: count("high"),
				medium: count("medium"),
				low: count("low"),
			},
			suggestions,
			restock: discounts.restock,
			accepted: decisions.filter((d) => d.action === "accepted" && d.product),
			rejected: decisions.filter((d) => d.action === "rejected" && d.product),
			rules: { ...discounts.rules, reject_snooze_days: SNOOZE_DAYS },
		});
	} catch (error) {
		sendError(res, "getDiscountSuggestions", error);
	}
};

// POST /api/discounts/:productId/accept  (admin) - applies the suggested discount to the product's price
export const acceptDiscount = async (req, res) => {
	try {
		const { productId } = req.params;
		const blocked = await checkCanDecide(productId);
		if (blocked) return res.status(blocked.status).json({ message: blocked.message });

		const suggestion = await findSuggestion(productId);
		if (!suggestion) {
			return res.status(404).json({ message: "The Discount Engine has no suggestion for this product right now" });
		}
		const product = await Product.findById(productId);
		if (!product) return res.status(404).json({ message: "Product not found" });

		const pct = suggestion.suggested_discount_pct;
		const originalPrice = product.price;
		const newPrice = Math.round(originalPrice * (1 - pct / 100));

		// record the decision first: the unique index stops a double click applying it twice
		const decision = await DiscountDecision.create({
			product: product._id,
			action: "accepted",
			discountPercentage: pct,
			originalPrice,
			newPrice,
			fsn: suggestion.fsn,
			reasons: suggestion.reasons,
			decidedBy: req.user._id,
		});

		try {
			product.price = newPrice;
			await product.save();
		} catch (error) {
			await DiscountDecision.deleteOne({ _id: decision._id }); // keep the two in step
			throw error;
		}
		if (product.isFeatured) await updateFeaturedProductsCache(); // homepage shows the new price

		res.status(201).json({ message: `${pct}% discount applied`, decision, product });
	} catch (error) {
		sendError(res, "acceptDiscount", error);
	}
};

// POST /api/discounts/:productId/reject  (admin) - hides the suggestion for SNOOZE_DAYS
export const rejectDiscount = async (req, res) => {
	try {
		const { productId } = req.params;
		const blocked = await checkCanDecide(productId);
		if (blocked) return res.status(blocked.status).json({ message: blocked.message });

		const suggestion = await findSuggestion(productId);
		if (!suggestion) {
			return res.status(404).json({ message: "The Discount Engine has no suggestion for this product right now" });
		}
		const product = await Product.findById(productId).select("price");
		if (!product) return res.status(404).json({ message: "Product not found" });

		const decision = await DiscountDecision.create({
			product: product._id,
			action: "rejected",
			discountPercentage: suggestion.suggested_discount_pct,
			originalPrice: product.price,
			fsn: suggestion.fsn,
			reasons: suggestion.reasons,
			decidedBy: req.user._id,
			snoozeUntil: new Date(Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000),
		});

		res.status(201).json({ message: `Suggestion hidden for ${SNOOZE_DAYS} days`, decision });
	} catch (error) {
		sendError(res, "rejectDiscount", error);
	}
};

// POST /api/discounts/decisions/:decisionId/undo  (admin)
// accepted -> original price restored; rejected -> the suggestion comes back
export const undoDecision = async (req, res) => {
	try {
		const { decisionId } = req.params;
		if (!mongoose.isValidObjectId(decisionId)) return res.status(400).json({ message: "Invalid decision id" });

		const decision = await DiscountDecision.findById(decisionId);
		if (!decision || decision.status !== "active") {
			return res.status(404).json({ message: "No active decision with this id" });
		}

		let message = "Rejection undone, the suggestion is back";
		if (decision.action === "accepted") {
			const product = await Product.findById(decision.product);
			if (!product) {
				message = "Discount undone (the product no longer exists)";
			} else if (Math.abs(product.price - decision.newPrice) > 0.005) {
				// someone edited the price after the discount: don't overwrite their change
				message = `Discount undone, but the price was changed to ${product.price} since, so it was left as it is`;
			} else {
				product.price = decision.originalPrice;
				await product.save();
				if (product.isFeatured) await updateFeaturedProductsCache();
				message = `Discount undone, price restored to ${decision.originalPrice}`;
			}
		}

		decision.status = "undone";
		decision.undoneBy = req.user._id;
		decision.undoneAt = new Date();
		await decision.save();

		res.json({ message, decision });
	} catch (error) {
		sendError(res, "undoDecision", error);
	}
};