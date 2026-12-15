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

router.get("/", protectRoute, adminRoute, async (req, res) => {
	try {
		const analyticsData = await getAnalyticsData();

		const endDate = new Date();
		const startDate = new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);

		const dailySalesData = await getDailySalesData(startDate, endDate, safeTimeZone(req.query.tz));
		
		res.json({
			analyticsData,
			dailySalesData,
		});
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
