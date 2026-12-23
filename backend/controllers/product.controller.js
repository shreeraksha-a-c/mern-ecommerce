import { redis } from "../lib/redis.js";
import cloudinary from "../lib/cloudinary.js";
import Product, { GENDERS } from "../models/product.model.js";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import mongoose from "mongoose";
import { getTrendRows } from "../lib/trendEngine.js";
import { scheduleMatching } from "../lib/matcher.js";
import { notifyProductChange } from "../lib/productAlerts.js";
import { sendProductRemovedEmail } from "../lib/sellerEmails.js";
import { activeSellerFilter, getSuspendedSellerIds, isSellerSuspended } from "../lib/suspendedSellers.js";

// keeps only valid departments, no duplicates; null if nothing valid was picked
const parseGenders = (value) => {
	if (!Array.isArray(value)) return null;
	const clean = [...new Set(value.filter((g) => GENDERS.includes(g)))];
	return clean.length ? clean : null;
};
const GENDERS_ERROR = { message: "Pick at least one gender" };

// returns a non-negative whole number, or null when the value isn't one
const parseStock = (value) => {
	const n = Number(value);
	return Number.isInteger(n) && n >= 0 ? n : null;
};

// drops products whose seller is suspended (for cached lists)
const hideSuspended = async (products) => {
	const suspended = new Set((await getSuspendedSellerIds()).map(String));
	if (!suspended.size) return products;
	return products.filter((p) => !suspended.has(String(p.vendor?._id ?? p.vendor)));
};

export const getAllProducts = async (req, res) => {
	try {
		const products = await Product.find({}); // find all products
		res.json({ products });
	} catch (error) {
		console.log("Error in getAllProducts controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export const getFeaturedProducts = async (req, res) => {
	try {
		let featuredProducts = await redis.get("featured_products");
		if (featuredProducts) {
			return res.json(await hideSuspended(JSON.parse(featuredProducts)));
		}

		// if not in redis, fetch from mongodb
		// .lean() is gonna return a plain javascript object instead of a mongodb document
		// which is good for performance
		featuredProducts = await Product.find({ isFeatured: true }).lean();

		if (!featuredProducts) {
			return res.status(404).json({ message: "No featured products found" });
		}

		// store in redis for future quick access

		await redis.set("featured_products", JSON.stringify(featuredProducts));

		res.json(await hideSuspended(featuredProducts));
	} catch (error) {
		console.log("Error in getFeaturedProducts controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export const createProduct = async (req, res) => {
	try {
		const { name, description, price, image, category, stock, genders } = req.body;

		const gendersValue = genders === undefined ? ["women", "men"] : parseGenders(genders);
		if (!gendersValue) return res.status(400).json(GENDERS_ERROR);

		let stockValue = 0;
		if (stock !== undefined) {
			stockValue = parseStock(stock);
			if (stockValue === null) {
				return res.status(400).json({ message: "stock must be a non-negative whole number" });
			}
		}

		let cloudinaryResponse = null;

		if (image) {
			cloudinaryResponse = await cloudinary.uploader.upload(image, { folder: "products" });
		}

		const product = await Product.create({
			name,
			description,
			price,
			image: cloudinaryResponse?.secure_url ? cloudinaryResponse.secure_url : "",
			category,
			stock: stockValue,
			genders: gendersValue,
		});

		scheduleMatching();
		res.status(201).json(product);
	} catch (error) {
		console.log("Error in createProduct controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export const deleteProduct = async (req, res) => {
	try {
		const product = await Product.findById(req.params.id);

		if (!product) {
			return res.status(404).json({ message: "Product not found" });
		}

		const reason = String(req.body?.reason || "").trim().slice(0, 500);
		if (product.vendor && !reason) {
			return res.status(400).json({ message: "Please give a reason - the seller will be told" });
		}

		if (product.image) {
			const publicId = product.image.split("/").pop().split(".")[0];
			try {
				await cloudinary.uploader.destroy(`products/${publicId}`);
				console.log("deleted image from cloduinary");
			} catch (error) {
				console.log("error deleting image from cloduinary", error);
			}
		}

		await Product.findByIdAndDelete(req.params.id);

		if (product.vendor) sendProductRemovedEmail(product.vendor, product.name, reason);

		scheduleMatching();
		res.json({ message: "Product deleted successfully" });
	} catch (error) {
		console.log("Error in deleteProduct controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/products/recommendations  (public; personalised when logged in)
export const getRecommendedProducts = async (req, res) => {
	try {
		const SIZE = 4;
		const projection = { _id: 1, name: 1, description: 1, image: 1, price: 1, category: 1, stock: 1 };
		const categories = new Set();
		const excludeIds = [];

		if (req.user) {
			const user = await User.findById(req.user._id).populate("wishlist", "category");
			user.wishlist.forEach((p) => p?.category && categories.add(p.category));
			user.cartItems.forEach((item) => excludeIds.push(item._id));

			const orders = await Order.find({ user: req.user._id })
				.sort({ createdAt: -1 })
				.limit(20)
				.populate("products.product", "category");
			orders.forEach((order) =>
				order.products.forEach((line) => {
					if (!line.product) return; // product was deleted
					categories.add(line.product.category);
					excludeIds.push(line.product._id);
				})
			);
		}
		const sellerFilter = await activeSellerFilter();
		let products = [];
		if (categories.size > 0) {
			products = await Product.aggregate([
				{ $match: { category: { $in: [...categories] }, _id: { $nin: excludeIds }, ...sellerFilter } },
				{ $sample: { size: SIZE } },
				{ $project: projection },
			]);
		}

		// not enough personalised picks -> top up with random products
		if (products.length < SIZE) {
			const alreadyPicked = [...excludeIds, ...products.map((p) => p._id)];
			const filler = await Product.aggregate([
				{ $match: { _id: { $nin: alreadyPicked }, ...sellerFilter } },
				{ $sample: { size: SIZE - products.length } },
				{ $project: projection },
			]);
			products = [...products, ...filler];
		}

		res.json(products);
	} catch (error) {
		console.log("Error in getRecommendedProducts controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/products/category/:category?gender=women
export const getProductsByCategory = async (req, res) => {
	const { category } = req.params;
	const { gender } = req.query;
	try {
		const filter = { category, ...(await activeSellerFilter()) };
		if (GENDERS.includes(gender)) {
			filter.$or = [{ genders: gender }];
			// never-tagged products count as unisex: Women and Men, not Kids
			if (gender !== "kids") filter.$or.push({ genders: { $exists: false } });
		}
		const products = await Product.find(filter).lean();
		res.json({ products: await withBestPrice(products) });
	} catch (error) {
		console.log("Error in getProductsByCategory controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export const toggleFeaturedProduct = async (req, res) => {
	try {
		const product = await Product.findById(req.params.id);
		if (product) {
			product.isFeatured = !product.isFeatured;
			const updatedProduct = await product.save();
			await updateFeaturedProductsCache();
			res.json(updatedProduct);
		} else {
			res.status(404).json({ message: "Product not found" });
		}
	} catch (error) {
		console.log("Error in toggleFeaturedProduct controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export async function updateFeaturedProductsCache() {
	try {
		// The lean() method  is used to return plain JavaScript objects instead of full Mongoose documents. This can significantly improve performance

		const featuredProducts = await Product.find({ isFeatured: true }).lean();
		await redis.set("featured_products", JSON.stringify(featuredProducts));
	} catch (error) {
		console.log("error in update cache function");
	}
}

// uploads a new image (data URL), then removes the old one if it was on our Cloudinary
const replaceProductImage = async (product, image) => {
	const oldImage = product.image;
	const uploaded = await cloudinary.uploader.upload(image, { folder: "products" });
	product.image = uploaded.secure_url;

	// seeded products use /public or Unsplash images - only delete what we uploaded
	if (oldImage?.includes("res.cloudinary.com")) {
		const publicId = oldImage.split("/").pop().split(".")[0];
		try {
			await cloudinary.uploader.destroy(`products/${publicId}`);
		} catch (error) {
			console.log("error deleting old image from cloudinary", error.message);
		}
	}
};

// ---------------------------------------------------------------------------
// NEW: update, search/filter, bestsellers, trending
// ---------------------------------------------------------------------------

// PUT /api/products/:id  (admin) - edit name, description, price, category, image
export const updateProduct = async (req, res) => {
	try {
		const product = await Product.findById(req.params.id);
		if (!product) {
			return res.status(404).json({ message: "Product not found" });
		}

		const before = { price: product.price, stock: product.stock };

		const { name, description, price, category, image, stock, genders } = req.body;

		if (stock !== undefined) {
			const stockValue = parseStock(stock);
			if (stockValue === null) {
				return res.status(400).json({ message: "stock must be a non-negative whole number" });
			}
			product.stock = stockValue;
		}

		if (name !== undefined) product.name = name;
		if (description !== undefined) product.description = description;
		if (category !== undefined) product.category = category;
		if (genders !== undefined) {
			const gendersValue = parseGenders(genders);
			if (!gendersValue) return res.status(400).json(GENDERS_ERROR);
			product.genders = gendersValue;
		}
		if (price !== undefined) {
			if (Number.isNaN(Number(price)) || Number(price) < 0) {
				return res.status(400).json({ message: "Price must be a non-negative number" });
			}
			product.price = Number(price);
		}

		// only upload when a new image (base64 / data URL) is sent; an existing http(s) URL means "unchanged"
		if (typeof image === "string" && image.startsWith("data:image/")) {
			await replaceProductImage(product, image);
		}

		const updatedProduct = await product.save();

		notifyProductChange(before, updatedProduct);

		// keep the Redis cache of featured products in sync
		if (updatedProduct.isFeatured) {
			await updateFeaturedProductsCache();
		}

		scheduleMatching();
		res.json(updatedProduct);
	} catch (error) {
		console.log("Error in updateProduct controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/products/search?q=&category=&minPrice=&maxPrice=&sort=&page=&limit=   (public)
// sort: newest (default) | oldest | price_asc | price_desc | name_asc
export const searchProducts = async (req, res) => {
	try {
		const { q, category, minPrice, maxPrice, sort } = req.query;
		const page = Math.max(parseInt(req.query.page) || 1, 1);
		const limit = Math.min(Math.max(parseInt(req.query.limit) || 12, 1), 50);

		const filter = { ...(await activeSellerFilter()) };

		// typeof checks stop query-string tricks like ?q[$ne]=x (NoSQL injection)
		if (typeof q === "string" && q.trim()) {
			const safe = q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); // escape regex characters
			filter.$or = [{ name: { $regex: safe, $options: "i" } }, { description: { $regex: safe, $options: "i" } }];
		}
		if (typeof category === "string" && category) {
			filter.category = category;
		}

		const min = Number(minPrice);
		const max = Number(maxPrice);
		if (minPrice !== undefined && minPrice !== "" && !Number.isNaN(min)) {
			filter.price = { ...filter.price, $gte: min };
		}
		if (maxPrice !== undefined && maxPrice !== "" && !Number.isNaN(max)) {
			filter.price = { ...filter.price, $lte: max };
		}

		const sortOptions = {
			newest: { createdAt: -1 },
			oldest: { createdAt: 1 },
			price_asc: { price: 1 },
			price_desc: { price: -1 },
			name_asc: { name: 1 },
		};
		const sortBy = sortOptions[sort] || sortOptions.newest;

		const [products, total] = await Promise.all([
			Product.find(filter)
				.sort(sortBy)
				.skip((page - 1) * limit)
				.limit(limit),
			Product.countDocuments(filter),
		]);

		res.json({ products, page, totalPages: Math.ceil(total / limit), total });
	} catch (error) {
		console.log("Error in searchProducts controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// shared aggregation: top products by units sold, optionally only orders from the last `days` days
const getTopSelling = async ({ days, limit }) => {
	const match = { status: { $nin: ["cancelled", "refunded"] } };
	if (days) {
		match.createdAt = { $gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) };
	}

	return Order.aggregate([
		{ $match: match },
		{ $unwind: "$products" },
		{
			$group: {
				_id: "$products.product",
				unitsSold: { $sum: "$products.quantity" },
				revenue: { $sum: { $multiply: ["$products.price", "$products.quantity"] } },
			},
		},
		{ $sort: { unitsSold: -1 } },
		{ $limit: limit },
		{ $lookup: { from: "products", localField: "_id", foreignField: "_id", as: "product" } },
		{ $unwind: "$product" }, // drops products that were deleted since
		{
			$project: {
				_id: 0,
				unitsSold: 1,
				revenue: 1,
				product: { _id: 1, name: 1, description: 1, image: 1, price: 1, category: 1 },
			},
		},
	]);
};

// full product docs for these ids, in the same order, skipping deleted products
const productsInOrder = async (ids) => {
	const products = await Product.find({ _id: { $in: ids }, ...(await activeSellerFilter()) }).lean();
	const byId = new Map(products.map((p) => [String(p._id), p]));
	return ids.map((id) => byId.get(String(id))).filter(Boolean);
};

const parseLimit = (q) => Math.min(Math.max(parseInt(q) || 5, 1), 20);

// GET /api/products/bestsellers?limit=5  (public) - top sellers of the last 30 days
export const getBestsellers = async (req, res) => {
	try {
		const limit = parseLimit(req.query.limit);
		const rows = await getTrendRows();

		const ids = rows
			? rows
					.filter((r) => r.is_bestseller)
					.sort((a, b) => b.units_30d - a.units_30d)
					.slice(0, limit)
					.map((r) => r.product_id)
			: (await getTopSelling({ limit })).map((r) => r.product._id); // engine offline: all-time top sellers

		res.json(await productsInOrder(ids));
	} catch (error) {
		console.log("Error in getBestsellers controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/products/trending?limit=5  (public) - selling much faster this week than last week
export const getTrending = async (req, res) => {
	try {
		const limit = parseLimit(req.query.limit);
		const rows = await getTrendRows();

		const ids = rows
			? rows
					.filter((r) => r.is_trending)
					.sort((a, b) => b.growth_pct - a.growth_pct)
					.slice(0, limit)
					.map((r) => r.product_id)
			: (await getTopSelling({ days: 7, limit })).map((r) => r.product._id); // engine offline: top sellers this week

		res.json(await productsInOrder(ids));
	} catch (error) {
		console.log("Error in getTrending controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// PATCH /api/products/:id/stock  body: { stock }  (admin) - set stock directly (e.g. after a restock)
export const updateStock = async (req, res) => {
	try {
		const { stock } = req.body;
		if (stock === undefined || Number.isNaN(Number(stock)) || Number(stock) < 0) {
			return res.status(400).json({ message: "stock must be a non-negative number" });
		}

		const before = await Product.findById(req.params.id).select("price stock").lean();
		const product = await Product.findByIdAndUpdate(req.params.id, { stock: Number(stock) }, { new: true });
		if (!product) {
			return res.status(404).json({ message: "Product not found" });
		}
		notifyProductChange(before, product);

		res.json(product);
	} catch (error) {
		console.log("Error in updateStock controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export const createVendorProduct = async (req, res) => {
	try {
		const { name, description, price, image, category, stock, genders } = req.body;
		if (!name || !description || price === undefined || !image || !category) {
			return res.status(400).json({ message: "name, description, price, image and category are required" });
		}

		const gendersValue = genders === undefined ? ["women", "men"] : parseGenders(genders);
		if (!gendersValue) return res.status(400).json(GENDERS_ERROR);

		let stockValue = 0;
		if (stock !== undefined) {
			stockValue = parseStock(stock);
			if (stockValue === null) {
				return res.status(400).json({ message: "stock must be a non-negative whole number" });
			}
		}

		const cloudinaryResponse = await cloudinary.uploader.upload(image, { folder: "products" });

		const product = await Product.create({
			name,
			description,
			price,
			category,
			image: cloudinaryResponse.secure_url,
			vendor: req.user._id,
			stock: stockValue,
			genders: gendersValue,
		});

		scheduleMatching();
		res.status(201).json(product);
	} catch (error) {
		console.log("Error in createVendorProduct controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/products/vendor/mine  (vendor or admin) - only this vendor's products
export const getMyVendorProducts = async (req, res) => {
	try {
		const products = await Product.find({ vendor: req.user._id });
		res.json(products);
	} catch (error) {
		console.log("Error in getMyVendorProducts controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// PUT /api/products/vendor/:id  (vendor or admin) - vendor can only edit their own product
export const updateVendorProduct = async (req, res) => {
	try {
		const product = await Product.findById(req.params.id);
		if (!product) {
			return res.status(404).json({ message: "Product not found" });
		}

		const before = { price: product.price, stock: product.stock };


		if (req.user.role === "vendor" && String(product.vendor) !== String(req.user._id)) {
			return res.status(403).json({ message: "You can only edit your own products" });
		}

		const { name, description, price, category, stock, genders, image } = req.body;
		if (name !== undefined) product.name = name;
		if (description !== undefined) product.description = description;
		if (category !== undefined) product.category = category;
		if (genders !== undefined) {
			const gendersValue = parseGenders(genders);
			if (!gendersValue) return res.status(400).json(GENDERS_ERROR);
			product.genders = gendersValue;
		}
		if (price !== undefined) {
			if (Number.isNaN(Number(price)) || Number(price) < 0) {
				return res.status(400).json({ message: "Price must be a non-negative number" });
			}
			product.price = Number(price);
		}

		if (stock !== undefined) {
			const stockValue = parseStock(stock);
			if (stockValue === null) {
				return res.status(400).json({ message: "stock must be a non-negative whole number" });
			}
			product.stock = stockValue;
		}

		if (typeof image === "string" && image.startsWith("data:image/")) {
			await replaceProductImage(product, image);
		}

		await product.save();
		notifyProductChange(before, product);
		if (product.isFeatured) await updateFeaturedProductsCache(); // keep the homepage's cached featured list in sync
		scheduleMatching();
		res.json(product);
	} catch (error) {
		console.log("Error in updateVendorProduct controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// DELETE /api/products/vendor/:id  (vendor or admin) - vendor can only delete their own product
export const deleteVendorProduct = async (req, res) => {
	try {
		const product = await Product.findById(req.params.id);
		if (!product) {
			return res.status(404).json({ message: "Product not found" });
		}
		if (req.user.role === "vendor" && String(product.vendor) !== String(req.user._id)) {
			return res.status(403).json({ message: "You can only delete your own products" });
		}

		await Product.findByIdAndDelete(req.params.id);
		scheduleMatching();
		res.json({ message: "Product deleted" });
	} catch (error) {
		console.log("Error in deleteVendorProduct controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/products/:id  (public)
export const getProductById = async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid product id" });
		}
		const product = await Product.findById(id).populate("vendor", "name");
		if (!product) {
			return res.status(404).json({ message: "Product not found" });
		}
		if (await isSellerSuspended(product.vendor?._id)) {
			return res.status(404).json({ message: "Product not available" });
		}
		res.json(product);
	} catch (error) {
		console.log("Error in getProductById controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// // GET /api/products/categories  (public)
// export const getCategories = async (req, res) => {
// 	try {
// 		const categories = await Product.distinct("category");
// 		res.json(categories.sort());
// 	} catch (error) {
// 		console.log("Error in getCategories controller", error.message);
// 		res.status(500).json({ message: "Server error", error: error.message });
// 	}
// };

// GET /api/products/low-stock?threshold=5  (vendor or admin) - vendors only see their own
export const getLowStockProducts = async (req, res) => {
	try {
		const threshold = Math.max(parseInt(req.query.threshold) || 5, 0);
		const filter = { stock: { $lte: threshold } };
		if (req.user.role === "vendor") filter.vendor = req.user._id;

		const products = await Product.find(filter).sort({ stock: 1 });
		res.json(products);
	} catch (error) {
		console.log("Error in getLowStockProducts controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// one row of numbers for the admin/vendor trend tables (zeros if it didn't sell in 30 days)
const insightRow = (product, r) => ({
	_id: product._id,
	name: product.name,
	image: product.image,
	category: product.category,
	price: product.price,
	stock: product.stock,
	unitsSold30d: r?.units_30d ?? 0,
	revenue30d: r?.revenue_30d ?? 0,
	recent7d: r?.recent_7d ?? 0,
	prev7d: r?.prev_7d ?? 0,
	growthPct: r?.growth_pct ?? 0,
	isTrending: r?.is_trending ?? false,
	isBestseller: r?.is_bestseller ?? false,
});

const ENGINE_OFFLINE = { message: "Trend engine is offline. Start the ai-service to see these numbers." };

// GET /api/products/insights  (admin) - every product that sold in the last 30 days
export const getTrendInsights = async (req, res) => {
	try {
		const rows = await getTrendRows();
		if (!rows) return res.status(503).json(ENGINE_OFFLINE);

		const rowById = new Map(rows.map((r) => [r.product_id, r]));
		const products = await Product.find({ _id: { $in: rows.map((r) => r.product_id) } }).lean();
		res.json(
			products.map((p) => insightRow(p, rowById.get(String(p._id)))).sort((a, b) => b.unitsSold30d - a.unitsSold30d)
		);
	} catch (error) {
		console.log("Error in getTrendInsights controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// GET /api/products/insights/mine  (vendor) - only this vendor's own products
export const getMyTrendInsights = async (req, res) => {
	try {
		const rows = await getTrendRows();
		if (!rows) return res.status(503).json(ENGINE_OFFLINE);

		const rowById = new Map(rows.map((r) => [r.product_id, r]));
		const products = await Product.find({ vendor: req.user._id }).lean();
		res.json(
			products.map((p) => insightRow(p, rowById.get(String(p._id)))).sort((a, b) => b.unitsSold30d - a.unitsSold30d)
		);
	} catch (error) {
		console.log("Error in getMyTrendInsights controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// in-stock listings cheapest first, then out-of-stock ones; only an in-stock listing can be "best price"
const rankListings = (listings) => {
	const inStock = listings.filter((l) => l.stock > 0).sort((a, b) => a.price - b.price);
	const outOfStock = listings.filter((l) => !(l.stock > 0)).sort((a, b) => a.price - b.price);
	return [...inStock, ...outOfStock].map((l, i) => ({ ...l, isBestPrice: i === 0 && l.stock > 0 }));
};

// GET /api/products/:id/sellers  (public) - every listing of the same item, best deal first
export const getProductSellers = async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid product id" });
		}
		const product = await Product.findById(id).select("groupId").lean();
		if (!product) return res.status(404).json({ message: "Product not found" });
		if (!product.groupId) return res.json([]); // not sold by anyone else

		const listings = await Product.find({ groupId: product.groupId, ...(await activeSellerFilter()) })
			.select("name image price stock vendor")
			.populate("vendor", "name")
			.lean();
		res.json(rankListings(listings));
	} catch (error) {
		console.log("Error in getProductSellers controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// marks the cheapest in-stock listing of each matched group with isBestPrice (for product cards)
export const withBestPrice = async (products) => {
	const groupIds = [...new Set(products.map((p) => p.groupId).filter(Boolean))];
	if (!groupIds.length) return products;

	const best = await Product.aggregate([
		{ $match: { groupId: { $in: groupIds }, stock: { $gt: 0 }, ...(await activeSellerFilter()) } },
		{ $sort: { price: 1, _id: 1 } },
		{ $group: { _id: "$groupId", bestId: { $first: "$_id" } } },
	]);
	const bestIds = new Set(best.map((b) => String(b.bestId)));
	return products.map((p) => ({ ...p, isBestPrice: bestIds.has(String(p._id)) }));
};