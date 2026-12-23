import mongoose from "mongoose";
export const GENDERS = ["women", "men", "kids"];
const productSchema = new mongoose.Schema(
	{
		name: {
			type: String,
			required: true,
		},
		description: {
			type: String,
			required: true,
		},
		price: {
			type: Number,
			min: 0,
			required: true,
		},
		image: {
			type: String,
			required: [true, "Image is required"],
		},
		category: {
			type: String,
			required: true,
		},
		genders: {
			type: [{ type: String, enum: GENDERS }],
			default: ["women", "men"], // unisex
		},
		isFeatured: {
			type: Boolean,
			default: false,
		},
		vendor: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "User",
		},
		stock: {
			type: Number,
			min: 0,
			default: 0,
		},
	},
	{ timestamps: true }
);

const Product = mongoose.model("Product", productSchema);

export default Product;
