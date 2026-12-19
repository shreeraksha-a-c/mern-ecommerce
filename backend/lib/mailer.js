import nodemailer from "nodemailer";

// Two Gmail senders:
//   "orders"  -> wardrobe.store.official@gmail.com  (order placed / shipped / delivered / cancelled / refunded)
//   "noreply" -> wardrobe.noreply@gmail.com         (password resets)
// Gmail only sends as the account you log in with, so each sender has its own app password.
const senderConfig = (sender) =>
	sender === "orders"
		? { user: process.env.ORDERS_EMAIL_USER, pass: process.env.ORDERS_EMAIL_PASS }
		: { user: process.env.NOREPLY_EMAIL_USER, pass: process.env.NOREPLY_EMAIL_PASS };

const transporters = {};

// created on first use, so .env is definitely loaded by then
const getTransporter = (sender) => {
	const { user, pass } = senderConfig(sender);
	if (!user || !pass) return null;
	if (!transporters[sender]) {
		const port = Number(process.env.SMTP_PORT || 465);
		transporters[sender] = nodemailer.createTransport({
			host: process.env.SMTP_HOST || "smtp.gmail.com",
			port,
			secure: port === 465,
			auth: { user, pass },
		});
	}
	return transporters[sender];
};

// from: "orders" | "noreply". If that sender isn't set up in .env, the email is printed instead (dev/demo).
export const sendMail = async ({ from = "noreply", to, subject, text, html }) => {
	const transporter = getTransporter(from);
	if (!transporter) {
		console.log(`\n[${from} email not configured - printing instead]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
		return;
	}
	await transporter.sendMail({ from: `Wardrobe <${senderConfig(from).user}>`, to, subject, text, html });
};