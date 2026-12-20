import User from "../models/user.model.js";

export const getSuspendedSellerIds = async () => {
	const users = await User.find({ role: "vendor", sellerStatus: "suspended" }).select("_id").lean();
	return users.map((u) => u._id);
};

// Spread into any Product query: Product.find({ ...filter, ...(await activeSellerFilter()) })
export const activeSellerFilter = async (field = "vendor") => {
	const ids = await getSuspendedSellerIds();
	return ids.length ? { [field]: { $nin: ids } } : {};
};

export const isSellerSuspended = async (vendorId) => {
	if (!vendorId) return false;
	const u = await User.findById(vendorId).select("sellerStatus").lean();
	return u?.sellerStatus === "suspended";
};