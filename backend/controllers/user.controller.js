import User from "../models/user.model.js";
import mongoose from "mongoose";
import { sendSellerStatusEmail } from "../lib/sellerEmails.js";

// GET /api/users  (admin) - every user with order count and total spent; password is never projected
export const getAllUsers = async (req, res) => {
	try {
		const users = await User.aggregate([
			{ $lookup: { from: "orders", localField: "_id", foreignField: "user", as: "orders" } },
			{
				$project: {
					name: 1,
					email: 1,
					role: 1,
					createdAt: 1,
					orderCount: { $size: "$orders" },
					totalSpent: {
						$sum: {
							$map: {
								input: {
									$filter: {
										input: "$orders",
										cond: { $not: { $in: ["$$this.status", ["cancelled", "refunded"]] } },
									},
								},
								in: "$$this.totalAmount",
							},
						},
					},
					sellerStatus: 1,
				},
			},
			{ $sort: { createdAt: -1 } },
		]);
		res.json(users);
	} catch (error) {
		console.log("Error in getAllUsers controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// PATCH /api/users/:id/seller-status  body: { status: "active" | "suspended", reason }  (admin)
export const setSellerStatus = async (req, res) => {
	try {
		const { status } = req.body;
		const reason = String(req.body.reason || "").trim().slice(0, 500);
		if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid user id" });
		if (!["active", "suspended"].includes(status)) return res.status(400).json({ message: "Status must be active or suspended" });
		if (status === "suspended" && !reason) return res.status(400).json({ message: "Please give a reason for suspending" });

		const vendor = await User.findById(req.params.id);
		if (!vendor) return res.status(404).json({ message: "User not found" });
		if (vendor.role !== "vendor") return res.status(400).json({ message: "Only sellers can be suspended" });
		if ((vendor.sellerStatus || "active") === status) return res.json(vendor);

		vendor.sellerStatus = status;
		vendor.suspendedReason = status === "suspended" ? reason : undefined;
		await vendor.save({ validateBeforeSave: false });

		sendSellerStatusEmail(vendor, status, reason);
		res.json({ _id: vendor._id, sellerStatus: vendor.sellerStatus, suspendedReason: vendor.suspendedReason });
	} catch (error) {
		console.log("Error in setSellerStatus controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};