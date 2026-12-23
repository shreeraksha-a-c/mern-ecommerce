import mongoose from "mongoose";

// One record per accept / reject made on a Discount Engine suggestion.
// Keeps the original price so an accepted discount can be undone.
const discountDecisionSchema = new mongoose.Schema(
	{
		product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
		action: { type: String, enum: ["accepted", "rejected"], required: true },
		discountPercentage: { type: Number, required: true, min: 0, max: 100 },
		originalPrice: { type: Number, required: true, min: 0 }, // price before the decision
		newPrice: { type: Number, min: 0 }, // only for accepted discounts
		fsn: { type: String, enum: ["fast", "slow", "non_moving", "new"] },
		reasons: [{ type: String }],
		decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
		// active: in force | undone: reversed by an admin | expired: a rejection whose snooze has passed
		status: { type: String, enum: ["active", "undone", "expired"], default: "active" },
		snoozeUntil: { type: Date }, // rejected suggestions stay hidden until this date
		undoneBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
		undoneAt: { type: Date },
	},
	{ timestamps: true }
);

// at most one active decision per product, so a double click can't apply a discount twice
discountDecisionSchema.index({ product: 1 }, { unique: true, partialFilterExpression: { status: "active" } });

const DiscountDecision = mongoose.model("DiscountDecision", discountDecisionSchema);

export default DiscountDecision;