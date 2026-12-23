// Wipes the catalog and starts fresh. Run from the project root:
//   node backend/resetCatalog.js --yes
// Deletes ALL products and ALL orders, empties every cart and wishlist, then inserts the catalog below.
// Users, categories and coupons are kept.
import mongoose from "mongoose";
import dotenv from "dotenv";
import Product from "./models/product.model.js";
import Order from "./models/order.model.js";
import User from "./models/user.model.js";
import Category from "./models/category.model.js";
import { redis } from "./lib/redis.js";

dotenv.config();

const UNISEX = ["women", "men"];
const U = (id) => `https://images.unsplash.com/${id}`;

// image is optional: without one, the product uses its category's picture from /public
// vendor: true -> owned by the first vendor account (so the vendor dashboard has products)
const CATALOG = [
	// jeans
	{ name: "Classic Denim Jeans", description: "Straight-fit mid-blue jeans in sturdy 12oz denim.", price: 1299, category: "jeans", genders: ["men"], stock: 30, isFeatured: true, image: U("photo-1542272604-787c3835535d") },
	{ name: "High-Rise Skinny Jeans", description: "Stretch denim with a high waist and ankle-length cut.", price: 1499, category: "jeans", genders: ["women"], stock: 25, vendor: true },
	{ name: "Kids Stretch Jeans", description: "Soft, stretchy jeans with an adjustable waistband.", price: 699, category: "jeans", genders: ["kids"], stock: 4 },

	// t-shirts
	{ name: "Everyday Cotton Tee", description: "Soft 100% cotton crew-neck tee for daily wear.", price: 499, category: "t-shirts", genders: UNISEX, stock: 50, isFeatured: true, image: U("photo-1521572163474-6864f9cf17ab") },
	{ name: "Relaxed Graphic Tee", description: "Oversized fit with a printed front graphic.", price: 699, category: "t-shirts", genders: ["women"], stock: 35, vendor: true },
	{ name: "Kids Printed Tee", description: "Breathable cotton tee with a playful print.", price: 349, category: "t-shirts", genders: ["kids"], stock: 40 },

	// shoes
	{ name: "Lightweight Running Shoes", description: "Cushioned running shoes with a breathable mesh upper.", price: 2499, category: "shoes", genders: UNISEX, stock: 20, isFeatured: true, image: U("photo-1595950653106-6c9ebd614d3a") },
	{ name: "Classic White Sneakers", description: "Minimal low-top sneakers that go with everything.", price: 1999, category: "shoes", genders: UNISEX, stock: 3, vendor: true, image: U("photo-1549298916-b41d501d3772") },
	{ name: "Kids Velcro Sneakers", description: "Easy on-off sneakers with a grippy sole.", price: 899, category: "shoes", genders: ["kids"], stock: 18 },

	// glasses
	{ name: "Aviator Sunglasses", description: "Metal-frame aviators with UV400 lenses.", price: 1199, category: "glasses", genders: UNISEX, stock: 22, isFeatured: true },
	{ name: "Cat-Eye Sunglasses", description: "Retro cat-eye frames with tinted lenses.", price: 999, category: "glasses", genders: ["women"], stock: 15, vendor: true },
	{ name: "Kids Polarised Sunglasses", description: "Flexible, unbreakable frames with polarised lenses.", price: 599, category: "glasses", genders: ["kids"], stock: 0 },

	// jackets
	{ name: "Leather Biker Jacket", description: "Genuine leather jacket with asymmetric zip.", price: 4999, category: "jackets", genders: ["men"], stock: 10, isFeatured: true, image: U("photo-1551028719-00167b16eac5") },
	{ name: "Cropped Denim Jacket", description: "Light-wash denim jacket with a cropped fit.", price: 1899, category: "jackets", genders: ["women"], stock: 12, vendor: true },
	{ name: "Kids Puffer Jacket", description: "Warm, water-resistant puffer with a hood.", price: 1499, category: "jackets", genders: ["kids"], stock: 14 },

	// suits (not shown under Kids)
	{ name: "Slim-Fit Navy Suit", description: "Two-piece navy suit in a wool blend.", price: 8999, category: "suits", genders: ["men"], stock: 8 },
	{ name: "Tailored Pantsuit", description: "Single-breasted blazer with matching straight trousers.", price: 7499, category: "suits", genders: ["women"], stock: 6, vendor: true },
	{ name: "Charcoal Three-Piece Suit", description: "Jacket, waistcoat and trousers in charcoal grey.", price: 10999, category: "suits", genders: ["men"], stock: 5 },

	// bags
	{ name: "Leather Backpack", description: "Full-grain leather backpack with a laptop sleeve.", price: 3499, category: "bags", genders: UNISEX, stock: 16, isFeatured: true },
	{ name: "Canvas Tote Bag", description: "Roomy canvas tote with an inner zip pocket.", price: 799, category: "bags", genders: ["women"], stock: 30, vendor: true },
	{ name: "Kids School Backpack", description: "Light backpack with padded straps and a bottle pocket.", price: 999, category: "bags", genders: ["kids"], stock: 20 },
];

const run = async () => {
	if (!process.argv.includes("--yes")) {
		console.log("This deletes ALL products and ALL orders and empties every cart and wishlist.");
		console.log("Run again with --yes to continue:  node backend/resetCatalog.js --yes");
		return;
	}

	await mongoose.connect(process.env.MONGO_URI);

	const categories = await Category.find().lean();
	const categoryImage = new Map(categories.map((c) => [c.slug, c.imageUrl]));
	const missing = [...new Set(CATALOG.map((p) => p.category))].filter((slug) => !categoryImage.has(slug));
	if (missing.length) throw new Error(`Missing categories: ${missing.join(", ")} - run node backend/seedCategories.js first`);

	const vendor = await User.findOne({ role: "vendor" }).lean();
	if (!vendor) console.log("No vendor account found - every product will be admin-owned");

	const { deletedCount: orders } = await Order.deleteMany({});
	const { deletedCount: products } = await Product.deleteMany({});
	await User.updateMany({}, { $set: { cartItems: [], wishlist: [] } });
	console.log(`Deleted ${products} products and ${orders} orders, emptied carts and wishlists`);

	const docs = CATALOG.map(({ vendor: byVendor, image, ...p }) => ({
		...p,
		image: image || categoryImage.get(p.category),
		vendor: byVendor && vendor ? vendor._id : undefined,
	}));
	await Product.insertMany(docs);
	console.log(`Inserted ${docs.length} products (${docs.filter((d) => d.vendor).length} owned by ${vendor?.name ?? "no vendor"})`);

	// the homepage caches featured products in Redis - drop it so the new ones show
	await Promise.race([redis.del("featured_products"), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
};

run()
	.catch((error) => {
		console.error("Reset failed:", error.message);
		process.exitCode = 1;
	})
	.finally(async () => {
		await mongoose.disconnect();
		redis.disconnect();
	});