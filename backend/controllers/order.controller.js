import mongoose from "mongoose";
import Order from "../models/order.model.js";
import { stripe } from "../lib/stripe.js";
import Product from "../models/product.model.js";
import { notifyOrder } from "../lib/orderEmails.js";
import { sendRefundAlert, sendDeliveryFeedback } from "../lib/jobs.js";
import { notifyProductChange } from "../lib/productAlerts.js";
import { notifyVendorsOrderClosed } from "../lib/vendorEmails.js";
import { sendReturnRequested, sendReturnDecision } from "../lib/returnEmails.js";

// statuses an admin can set manually ("refunded" is only set by the refund flow)
const ADMIN_STATUSES = ["processing", "shipped", "delivered", "cancelled"];
const ALL_STATUSES = [...ADMIN_STATUSES, "refunded"];

const VENDOR_STATUSES = ["shipped", "delivered"];

const refundAndRestock = async (order, finalStatus) => {
    if (order.paymentIntentId) {
        await stripe.refunds.create({ payment_intent: order.paymentIntentId });
    }
    await Promise.all(
        order.products.map(async (line) => {
            // findByIdAndUpdate returns the product as it was BEFORE the update
            const old = await Product.findByIdAndUpdate(line.product, { $inc: { stock: line.quantity } });
            if (old) notifyProductChange({ price: old.price, stock: old.stock }, { ...old.toObject(), stock: old.stock + line.quantity });
        })
    );
    order.status = finalStatus;
    await order.save();
    notifyOrder(order, finalStatus); // "cancelled" or "refunded"
    sendRefundAlert(order, finalStatus); // tell the admin
    notifyVendorsOrderClosed(order, finalStatus); // tell the vendors not to ship
};

// GET /api/orders/my  -> logged-in customer's order history
export const getMyOrders = async (req, res) => {
	try {
		const orders = await Order.find({ user: req.user._id })
			.populate("products.product", "name image category")
			.sort({ createdAt: -1 });

		res.json(orders);
	} catch (error) {
		console.log("Error in getMyOrders controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/orders/:id  -> a single order (owner or admin only)
export const getOrderById = async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid order id" });
		}

		const order = await Order.findById(id)
			.populate("products.product", "name image category")
			.populate("user", "name email");

		if (!order) {
			return res.status(404).json({ message: "Order not found" });
		}

		const ownerId = order.user?._id?.toString();
		if (req.user.role !== "admin" && ownerId !== req.user._id.toString()) {
			return res.status(403).json({ message: "Access denied" });
		}

		res.json(order);
	} catch (error) {
		console.log("Error in getOrderById controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/orders?status=&page=&limit=  -> all orders (admin only)
export const getAllOrders = async (req, res) => {
	try {
		//const { status } = req.query;
		const { status, user } = req.query;
		const page = Math.max(parseInt(req.query.page) || 1, 1);
		const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);

		const filter = {};
		if (typeof status === "string" && status) {
			if (!ALL_STATUSES.includes(status)) {
				return res.status(400).json({ message: `Invalid status. Use one of: ${ALL_STATUSES.join(", ")}` });
			}
			filter.status = status;
		}

		if (user) {
			if (!mongoose.isValidObjectId(user)) {
				return res.status(400).json({ message: "Invalid user id" });
			}
			filter.user = user;
		}

		const [orders, total] = await Promise.all([
			Order.find(filter)
				.populate("user", "name email")
				//.populate("products.product", "name image")
				.populate("products.product", "name image category")
				.sort({ createdAt: -1 })
				.skip((page - 1) * limit)
				.limit(limit),
			Order.countDocuments(filter),
		]);

		res.json({ orders, page, totalPages: Math.ceil(total / limit), total });
	} catch (error) {
		console.log("Error in getAllOrders controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// PATCH /api/orders/:id/status  body: { status }  -> update order status (admin only)
export const updateOrderStatus = async (req, res) => {
	try {
		const { id } = req.params;
		const { status } = req.body;

		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid order id" });
		}
		if (!ADMIN_STATUSES.includes(status)) {
			return res.status(400).json({ message: `Invalid status. Use one of: ${ADMIN_STATUSES.join(", ")}` });
		}

		const order = await Order.findById(id);
		if (!order) {
			return res.status(404).json({ message: "Order not found" });
		}
		if (order.status === "refunded" || order.status === "cancelled") {
			return res.status(400).json({ message: `${order.status} orders cannot be changed` });
		}
		if (status === "cancelled") {
			await refundAndRestock(order, "cancelled"); // cancelling a paid order = refund + restock
		} else {
			const changed = order.status !== status;
			order.status = status;
			if (status === "delivered") order.deliveredAt = new Date();
			await order.save();
			if (changed) {
				// "delivered" email first, then the feedback request
				notifyOrder(order, status).then(() => {
					if (status === "delivered") sendDeliveryFeedback(order);
				});
			}
		}
		res.json(order);
	} catch (error) {
		console.log("Error in updateOrderStatus controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// POST /api/orders/:id/refund  (admin only)
export const refundOrder = async (req, res) => {
	try {
		const { id } = req.params;

		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid order id" });
		}

		const order = await Order.findById(id);
		if (!order) {
			return res.status(404).json({ message: "Order not found" });
		}
		if (order.status === "refunded" || order.status === "cancelled") {
			return res.status(400).json({ message: `This order is already ${order.status}` });
		}
		if (!order.paymentIntentId) {
			return res.status(400).json({ message: "No payment record found for this order" });
		}
		await refundAndRestock(order, "refunded");
		res.json({ message: "Order refunded", order });
	} catch (error) {
		console.log("Error in refundOrder controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// POST /api/orders/:id/cancel (customer)
export const cancelMyOrder = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({ message: "Invalid order id" });
        }
        const order = await Order.findById(id);
        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }
        if (order.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: "Access denied" });
        }
        if (order.status !== "processing") {
            return res.status(400).json({ message: `Only processing orders can be cancelled` });
        }
        await refundAndRestock(order, "cancelled");
        res.json({ message: "Order cancelled and refunded", order });
    } catch (error) {
        console.log("Error in cancelMyOrder controller", error.message);
        res.status(500).json({ message: "Server error", error: error.message });
    }
};

// GET /api/orders/vendor  (vendor or admin) - orders containing this vendor's products, showing only their lines
export const getVendorOrders = async (req, res) => {
	try {
		const orders = await Order.find({ "products.vendor": req.user._id })
			.populate("products.product", "name image category")
			.populate("user", "name email")
			.sort({ createdAt: -1 });

		const result = orders.map((order) => {
			const lines = order.products.filter((line) => String(line.vendor) === String(req.user._id));
			return {
				_id: order._id,
				status: order.status,
				createdAt: order.createdAt,
				customer: order.user,
				shippingAddress: order.shippingAddress,
				products: lines,
				vendorSubtotal: lines.reduce((sum, line) => sum + line.price * line.quantity, 0),
			};
		});

		res.json(result);
	} catch (error) {
		console.log("Error in getVendorOrders controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// PATCH /api/orders/:id/vendor-status  body: { status: "shipped" | "delivered" }
export const vendorUpdateOrderStatus = async (req, res) => {
	try {
		const { id } = req.params;
		const { status } = req.body;

		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid order id" });
		}
		if (!VENDOR_STATUSES.includes(status)) {
			return res.status(400).json({ message: `Invalid status. Use one of: ${VENDOR_STATUSES.join(", ")}` });
		}

		const order = await Order.findById(id);
		if (!order) {
			return res.status(404).json({ message: "Order not found" });
		}

		const hasVendorLine = order.products.some((line) => String(line.vendor) === String(req.user._id));
		if (!hasVendorLine && req.user.role !== "admin") {
			return res.status(403).json({ message: "This order has none of your products" });
		}
		if (order.status === "refunded" || order.status === "cancelled") {
			return res.status(400).json({ message: `${order.status} orders cannot be changed` });
		}

		const changed = order.status !== status;
		order.status = status;
		if (status === "delivered") order.deliveredAt = new Date();
		await order.save();
		if (changed) {
			notifyOrder(order, status).then(() => {
				if (status === "delivered") sendDeliveryFeedback(order);
			});
		}

		res.json(order);
	} catch (error) {
		console.log("Error in vendorUpdateOrderStatus controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

const DAY = 24 * 60 * 60 * 1000;
const RETURN_DAYS = 7;
const RETURN_REASONS = ["damaged", "wrong_item", "size_fit", "not_as_described", "changed_mind", "other"];

// POST /api/orders/:id/return  body: { reason, details }  (customer, delivered orders only, within 7 days)
export const requestReturn = async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid order id" });

		const order = await Order.findById(id);
		if (!order) return res.status(404).json({ message: "Order not found" });
		if (String(order.user) !== String(req.user._id)) return res.status(403).json({ message: "Access denied" });
		if (order.status !== "delivered") return res.status(400).json({ message: "Only delivered orders can be returned" });
		if (order.returnRequest?.status) {
			return res.status(400).json({ message: `A return for this order was already ${order.returnRequest.status}` });
		}
		const deliveredAt = order.deliveredAt || order.updatedAt;
		if (Date.now() - new Date(deliveredAt).getTime() > RETURN_DAYS * DAY) {
			return res.status(400).json({ message: `Returns are only possible within ${RETURN_DAYS} days of delivery` });
		}
		if (!RETURN_REASONS.includes(req.body.reason)) return res.status(400).json({ message: "Please pick a reason" });

		order.returnRequest = {
			status: "requested",
			reason: req.body.reason,
			details: String(req.body.details || "").trim().slice(0, 1000),
			requestedAt: new Date(),
		};
		await order.save();

		sendReturnRequested(order);
		res.json(order);
	} catch (error) {
		console.log("Error in requestReturn controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// POST /api/orders/:id/return/decision  body: { decision: "approve" | "reject", note }  (admin)
export const decideReturn = async (req, res) => {
	try {
		const { id } = req.params;
		const { decision } = req.body;
		const note = String(req.body.note || "").trim().slice(0, 500);
		if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid order id" });
		if (!["approve", "reject"].includes(decision)) return res.status(400).json({ message: "Decision must be approve or reject" });

		const order = await Order.findById(id);
		if (!order) return res.status(404).json({ message: "Order not found" });
		if (order.returnRequest?.status !== "requested") {
			return res.status(400).json({ message: "There's no pending return request for this order" });
		}

		order.returnRequest.adminNote = note;
		order.returnRequest.decidedAt = new Date();

		if (decision === "reject") {
			if (!note) return res.status(400).json({ message: "Please give a reason for declining" });
			order.returnRequest.status = "rejected";
			await order.save();
			sendReturnDecision(order, false);
			return res.json(order);
		}

		order.returnRequest.status = "approved";
		await refundAndRestock(order, "refunded"); // refunds via Stripe, restocks, saves, sends refund emails
		sendReturnDecision(order, true);
		res.json(order);
	} catch (error) {
		console.log("Error in decideReturn controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// POST /api/orders/:id/vendor-cancel  body: { reason }  (vendor; only "processing" orders that contain ONLY their products)
export const vendorCancelOrder = async (req, res) => {
	try {
		const { id } = req.params;
		const reason = String(req.body.reason || "").trim().slice(0, 500);
		if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid order id" });
		if (!reason) return res.status(400).json({ message: "Please give a reason - the customer will see it" });

		const order = await Order.findById(id);
		if (!order) return res.status(404).json({ message: "Order not found" });

		const mine = (line) => String(line.vendor) === String(req.user._id);
		if (!order.products.some(mine)) return res.status(403).json({ message: "This order has none of your products" });
		if (!order.products.every(mine)) {
			return res.status(400).json({
				message: "This order also has other sellers' items, so it can't be cancelled from here. Please contact support.",
			});
		}
		if (order.status !== "processing") {
			return res.status(400).json({ message: "Only orders that haven't shipped yet can be cancelled" });
		}

		order.cancelledBy = "vendor";
		order.cancelReason = reason;
		await refundAndRestock(order, "cancelled"); // refunds, restocks, saves, emails customer + admin + vendor
		res.json({ message: "Order cancelled and refunded", order });
	} catch (error) {
		console.log("Error in vendorCancelOrder controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};