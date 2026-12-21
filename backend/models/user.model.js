import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
	{
		googleId: {
			type: String,
			unique: true,
			sparse: true,
		},
		name: {
			type: String,
			required: [true, "Name is required"],
		},
		email: {
			type: String,
			required: [true, "Email is required"],
			unique: true,
			lowercase: true,
			trim: true,
		},
		password: {
			type: String,
			required: [true, "Password is required"],
			minlength: [8, "Password must be at least 8 characters long"],
		},
		resetPasswordToken: { type: String, select: false }, // sha256 of the emailed token
		resetPasswordExpires: { type: Date, select: false },
		phone: {
			type: String,
			trim: true,
		},
		address: {
			line1: String,
			line2: String,
			city: String,
			state: String,
			postalCode: String,
			country: String,
		},
		cartItems: [
			{
				quantity: {
					type: Number,
					default: 1,
				},
				product: {
					type: mongoose.Schema.Types.ObjectId,
					ref: "Product",
				},
			},
		],
		wishlist: [
			{
				type: mongoose.Schema.Types.ObjectId,
				ref: "Product",
			},
		],
		// the coupon code the customer currently has applied at checkout, if any
		appliedCouponCode: {
			type: String,
			default: null,
		},
		role: {
			type: String,
			enum: ["customer", "admin", "vendor"],
			default: "customer",
		},
		// sellers only: suspended sellers can still log in, but the Vendor Portal is blocked
		sellerStatus: { type: String, enum: ["active", "suspended"], default: "active" },
		suspendedReason: { type: String, maxlength: 500 },
	},
	{
		timestamps: true,
	}
);

// Pre-save hook to hash password before saving to database
userSchema.pre("save", async function (next) {
	if (!this.isModified("password")) return next();

	try {
		const salt = await bcrypt.genSalt(10);
		this.password = await bcrypt.hash(this.password, salt);
		next();
	} catch (error) {
		next(error);
	}
});

userSchema.methods.comparePassword = async function (password) {
	return bcrypt.compare(password, this.password);
};

const User = mongoose.model("User", userSchema);

export default User;
