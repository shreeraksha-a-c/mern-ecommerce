import express from "express";
import { adminRoute, protectRoute } from "../middleware/auth.middleware.js";
import { getAnalyticsData, getDailySalesData, getExtraAnalytics } from "../controllers/analytics.controller.js";

const router = express.Router();

// ?tz=Asia/Kolkata from the frontend; anything invalid falls back to IST
const safeTimeZone = (tz) => {
	if (!tz) return "Asia/Kolkata";
	try {
		new Intl.DateTimeFormat("en", { timeZone: tz });
		return tz;
	} catch {
		return "Asia/Kolkata";
	}
};

// GET /api/analytics?from=ISO&to=ISO&tz=...  (admin) - defaults to the last 7 days
router.get("/", protectRoute, adminRoute, async (req, res) => {
	try {
		const DAY = 24 * 60 * 60 * 1000;
		const endDate = req.query.to ? new Date(req.query.to) : new Date();
		const startDate = req.query.from ? new Date(req.query.from) : new Date(endDate.getTime() - 7 * DAY);

		if (isNaN(startDate) || isNaN(endDate) || startDate > endDate) {
			return res.status(400).json({ message: "Invalid date range" });
		}
		if (endDate - startDate > 366 * DAY) {
			return res.status(400).json({ message: "Please pick a range of one year or less" });
		}

		const [analyticsData, dailySalesData] = await Promise.all([
			getAnalyticsData(startDate, endDate),
			getDailySalesData(startDate, endDate, safeTimeZone(req.query.tz)),
		]);

		res.json({ analyticsData, dailySalesData });
	} catch (error) {
		console.log("Error in analytics route", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
});

// GET /api/analytics/overview  (admin)
router.get("/overview", protectRoute, adminRoute, async (req, res) => {
	try {
		res.json(await getExtraAnalytics());
	} catch (error) {
		console.log("Error in analytics overview route", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
});

export default router;
