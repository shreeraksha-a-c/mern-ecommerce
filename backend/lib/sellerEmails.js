import User from "../models/user.model.js";
import { mail, safe } from "./accountEmails.js";

const clientUrl = () => process.env.CLIENT_URL || "http://localhost:5173";

// vendor: account suspended / reactivated by the admin
export const sendSellerStatusEmail = safe("Seller status", async (vendor, status, reason) => {
	const suspended = status === "suspended";
	await mail({
		from: "noreply",
		to: vendor.email,
		subject: suspended ? "Your Wardrobe seller account has been suspended" : "Your Wardrobe seller account is active again",
		title: suspended ? "Seller account suspended" : "Seller account reactivated",
		paragraphs: suspended
			? [
					`Hi ${vendor.name},`,
					"Your seller account has been suspended, so you can't add or edit products or update orders for now.",
					`Reason: ${reason}`,
					"If you think this is a mistake, contact us from the Help & Support page in your account.",
				]
			: [`Hi ${vendor.name},`, "Your seller account is active again. You can use the Vendor Portal as usual."],
		button: suspended
			? { label: "Open Help & Support", url: `${clientUrl()}/support` }
			: { label: "Open the Vendor Portal", url: `${clientUrl()}/vendor-dashboard` },
	});
});

// vendor: the admin removed one of their products
export const sendProductRemovedEmail = safe("Product removed", async (vendorId, productName, reason) => {
	const vendor = await User.findById(vendorId).select("name email").lean();
	if (!vendor?.email) return;
	await mail({
		from: "noreply",
		to: vendor.email,
		subject: `Your product "${productName}" was removed`,
		title: "A product was removed",
		paragraphs: [
			`Hi ${vendor.name},`,
			`Your product "${productName}" was removed from Wardrobe by our team.`,
			`Reason: ${reason}`,
			"If you have questions, contact us from the Help & Support page in your account.",
		],
		button: { label: "Open Help & Support", url: `${clientUrl()}/support` },
	});
});