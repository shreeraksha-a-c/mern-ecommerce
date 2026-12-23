import mongoose from "mongoose";
import Product from "../models/product.model.js";
import DiscountDecision from "../models/discountDecision.model.js";
import { callAnalytics } from "../lib/analyticsService.js";
import { updateFeaturedProductsCache } from "./product.controller.js";

const SNOOZE_DAYS = 14; // a rejected suggestion stays hidden this long

// vendors see and decide only on their own products; admins see everything
const vendorIdOf = (user) => (user.role === "vendor" ? String(user._id) : null);
const ownsProduct = (user, product) => user.role !== "vendor" || String(product.vendor) === String(user._id);
const NOT_YOURS = { status: 403, message: "You can only decide on your own products" };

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

// checks shared by accept and reject: valid id, product exists, caller owns it, no active decision yet.
// Returns { error } or { product }. Ownership is checked first, so a vendor learns nothing about others' products.
const loadDecidableProduct = async (req, productId) => {
	if (!mongoose.isValidObjectId(productId)) return { error: { status: 400, message: "Invalid product id" } };
	const product = await Product.findById(productId);
	if (!product) return { error: { status: 404, message: "Product not found" } };
	if (!ownsProduct(req.user, product)) return { error: NOT_YOURS };
	await expireOldRejections({ product: productId });
	if (await DiscountDecision.exists({ product: productId, status: "active" })) {
		return { error: { status: 409, message: "This product already has an active decision. Undo it first." } };
	}
	return { product };
};

// GET /api/discounts  (admin: every product, vendor: only their own)
// FSN summary, current suggestions (minus ones already decided), restock alerts and active decisions
export const getDiscountSuggestions = async (req, res) => {
	try {
		const vendorId = vendorIdOf(req.user);
		const scope = vendorId ? `?vendor_id=${vendorId}` : "";
		await expireOldRejections();
		const [fsn, discounts, allDecisions] = await Promise.all([
			callAnalytics(`/fsn${scope}`),
			callAnalytics(`/discounts${scope}`),
			DiscountDecision.find({ status: "active" })
				.populate("product", "name image price category vendor")
				.populate("decidedBy", "name")
				.sort({ createdAt: -1 })
				.lean(),
		]);
		const decisions = vendorId
			? allDecisions.filter((d) => d.product && String(d.product.vendor) === vendorId)
			: allDecisions;

		const decided = new Set(allDecisions.map((d) => String(d.product?._id ?? d.product)));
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

// POST /api/discounts/:productId/accept  (admin, or the vendor who owns the product)
// applies the suggested discount to the product's price
export const acceptDiscount = async (req, res) => {
	try {
		const { productId } = req.params;
		const { error, product } = await loadDecidableProduct(req, productId);
		if (error) return res.status(error.status).json({ message: error.message });

		const suggestion = await findSuggestion(productId);
		if (!suggestion) {
			return res.status(404).json({ message: "The Discount Engine has no suggestion for this product right now" });
		}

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

// POST /api/discounts/:productId/reject  (admin, or the vendor who owns the product)
// hides the suggestion for SNOOZE_DAYS
export const rejectDiscount = async (req, res) => {
	try {
		const { productId } = req.params;
		const { error, product } = await loadDecidableProduct(req, productId);
		if (error) return res.status(error.status).json({ message: error.message });

		const suggestion = await findSuggestion(productId);
		if (!suggestion) {
			return res.status(404).json({ message: "The Discount Engine has no suggestion for this product right now" });
		}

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

// POST /api/discounts/decisions/:decisionId/undo  (admin, or the vendor who owns the product)
// accepted -> original price restored; rejected -> the suggestion comes back
export const undoDecision = async (req, res) => {
	try {
		const { decisionId } = req.params;
		if (!mongoose.isValidObjectId(decisionId)) return res.status(400).json({ message: "Invalid decision id" });

		const decision = await DiscountDecision.findById(decisionId);
		if (!decision || decision.status !== "active") {
			return res.status(404).json({ message: "No active decision with this id" });
		}
		const product = await Product.findById(decision.product);
		if (req.user.role === "vendor" && (!product || !ownsProduct(req.user, product))) {
			return res.status(NOT_YOURS.status).json({ message: NOT_YOURS.message });
		}

		let message = "Rejection undone, the suggestion is back";
		if (decision.action === "accepted") {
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