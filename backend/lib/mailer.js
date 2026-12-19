import nodemailer from "nodemailer";

// real email if SMTP is set in .env, otherwise the message is printed in the terminal (handy for dev/demo)
const transporter = process.env.SMTP_HOST
	? nodemailer.createTransport({
			host: process.env.SMTP_HOST,
			port: Number(process.env.SMTP_PORT || 465),
			secure: Number(process.env.SMTP_PORT || 465) === 465,
			auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
		})
	: null;

export const sendMail = async ({ to, subject, text, html }) => {
	if (!transporter) {
		console.log(`\n[email not configured - printing instead]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
		return;
	}
	await transporter.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
};