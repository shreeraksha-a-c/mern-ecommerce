import User from "../models/user.model.js";
import { mail, safe } from "./accountEmails.js";
import { money } from "./orderEmails.js";

const clientUrl = () => process.env.CLIENT_URL || "http://localhost:5173";

// Call after a product's price or stock changed: notifyProductChange({ price, stock } before, product after).
// - customers with it in their CART get an email when the price changes (up or down)
// - customers with it in their WISHLIST get an email when it's back in stock or its price drops
// Fire-and-forget: never throws.
export const notifyProductChange = safe("Product alert", async (before, product) => {
	const priceChanged = before.price !== product.price;
	const priceDropped = product.price < before.price;
	const backInStock = before.stock === 0 && product.stock > 0;
	if (!priceChanged && !backInStock) return;

	const id = product._id;
	const url = `${clientUrl()}/product/${id}`;
	const oldPrice = money(before.price, "INR");
	const newPrice = money(product.price, "INR");

	// cart items use the product id as their _id
	const cartUsers = priceChanged
		? await User.find({ role: "customer", "cartItems._id": id }).select("name email").lean()
		: [];
	const inCart = new Set(cartUsers.map((u) => String(u._id)));

	for (const user of cartUsers) {
		await mail({
			from: "noreply",
			to: user.email,
			subject: priceDropped ? `Price drop on an item in your cart: ${product.name}` : `Price change on an item in your cart: ${product.name}`,
			title: priceDropped ? "Good news - an item in your cart got cheaper" : "An item in your cart changed price",
			paragraphs: [`Hi ${user.name},`, `${product.name} in your cart is now ${newPrice} (was ${oldPrice}).`],
			button: { label: "View your cart", url: `${clientUrl()}/cart` },
		});
	}

	if (!priceDropped && !backInStock) return;

	// wishlist alerts; people who already got a cart email for this price drop are skipped
	const wishlistUsers = await User.find({ role: "customer", wishlist: id }).select("name email").lean();
	for (const user of wishlistUsers) {
		if (!backInStock && inCart.has(String(user._id))) continue;
		const lines = [];
		if (backInStock) lines.push(`${product.name} from your wishlist is back in stock.`);
		if (priceDropped) lines.push(`It's now ${newPrice} (was ${oldPrice}).`);
		await mail({
			from: "noreply",
			to: user.email,
			subject: backInStock ? `Back in stock: ${product.name}` : `Price drop on your wishlist: ${product.name}`,
			title: backInStock ? "It's back in stock!" : "A wishlist item got cheaper",
			paragraphs: [`Hi ${user.name},`, ...lines, backInStock ? "Grab it before it sells out again." : ""].filter(Boolean),
			button: { label: "View product", url },
		});
	}
});