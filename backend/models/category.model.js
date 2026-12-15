import mongoose from "mongoose";
import { GENDERS } from "./product.model.js";

const categorySchema = new mongoose.Schema(
	{
		name: { type: String, required: true, trim: true },
		slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
		imageUrl: { type: String, default: "" },
		genders: {
			type: [{ type: String, enum: GENDERS }],
			default: GENDERS,
		},
	},
	{ timestamps: true }
);

const Category = mongoose.model("Category", categorySchema);

export default Category;