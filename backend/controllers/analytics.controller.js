import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import User from "../models/user.model.js";

export const getAnalyticsData = async (startDate, endDate) => {
	const totalUsers = await User.countDocuments();
	const totalProducts = await Product.countDocuments();

	const salesData = await Order.aggregate([
		{ $match: { status: { $nin: ["cancelled", "refunded"] }, createdAt: { $gte: startDate, $lte: endDate } } },
		{
			$group: {
				_id: null, // it groups all documents together,
				totalSales: { $sum: 1 },
				totalRevenue: { $sum: "$totalAmount" },
			},
		},
	]);

	const { totalSales, totalRevenue } = salesData[0] || { totalSales: 0, totalRevenue: 0 };

	return {
		users: totalUsers,
		products: totalProducts,
		totalSales,
		totalRevenue,
	};
};

export const getDailySalesData = async (startDate, endDate, timeZone = "Asia/Kolkata") => {
	try {
		const dailySalesData = await Order.aggregate([
			{
				$match: {
					status: { $nin: ["cancelled", "refunded"] },
					createdAt: {
						$gte: startDate,
						$lte: endDate,
					},
				},
			},
			{
				$group: {
					_id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: timeZone } },
					sales: { $sum: 1 },
					revenue: { $sum: "$totalAmount" },
				},
			},
			{ $sort: { _id: 1 } },
		]);

		// example of dailySalesData
		// [
		// 	{
		// 		_id: "2024-08-18",
		// 		sales: 12,
		// 		revenue: 1450.75
		// 	},
		// ]

		const dateArray = getDatesInRange(startDate, endDate, timeZone);
		
		// console.log(dateArray) // ['2024-08-18', '2024-08-19', ... ]

		return dateArray.map((date) => {
			const foundData = dailySalesData.find((item) => item._id === date);

			return {
				date,
				sales: foundData?.sales || 0,
				revenue: foundData?.revenue || 0,
			};
		});
	} catch (error) {
		throw error;
	}
};

function getDatesInRange(startDate, endDate, timeZone) {
	// "en-CA" formats as YYYY-MM-DD, matching $dateToString above
	const fmt = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
	const dates = new Set();
	for (let t = startDate.getTime(); t <= endDate.getTime(); t += 24 * 60 * 60 * 1000) {
		dates.add(fmt.format(new Date(t)));
	}
	dates.add(fmt.format(endDate));
	return [...dates];
}

export const getExtraAnalytics = async () => {
	const [ordersByStatus, salesByCategory, lowStock] = await Promise.all([
		Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
		Order.aggregate([
			{ $match: { status: { $nin: ["cancelled", "refunded"] } } },
			{ $unwind: "$products" },
			{ $lookup: { from: "products", localField: "products.product", foreignField: "_id", as: "product" } },
			{ $unwind: "$product" },
			{
				$group: {
					_id: "$product.category",
					unitsSold: { $sum: "$products.quantity" },
					revenue: { $sum: { $multiply: ["$products.price", "$products.quantity"] } },
				},
			},
			{ $sort: { revenue: -1 } },
		]),
		Product.find({ stock: { $lte: 5 } }).select("name category stock image").sort({ stock: 1 }).limit(10),
	]);

	return { ordersByStatus, salesByCategory, lowStock };
};