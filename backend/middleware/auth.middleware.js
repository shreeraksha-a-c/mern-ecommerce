import jwt from "jsonwebtoken";
import User from "../models/user.model.js";

export const protectRoute = async (req, res, next) => {
	try {
		const accessToken = req.cookies.accessToken;

		if (!accessToken) {
			return res.status(401).json({ message: "Unauthorized - No access token provided" });
		}

		try {
			const decoded = jwt.verify(accessToken, process.env.ACCESS_TOKEN_SECRET);
			const user = await User.findById(decoded.userId).select("-password");

			if (!user) {
				return res.status(401).json({ message: "User not found" });
			}

			req.user = user;

			next();
		} catch (error) {
			if (error.name === "TokenExpiredError") {
				return res.status(401).json({ message: "Unauthorized - Access token expired" });
			}
			throw error;
		}
	} catch (error) {
		console.log("Error in protectRoute middleware", error.message);
		return res.status(401).json({ message: "Unauthorized - Invalid access token" });
	}
};

export const adminRoute = (req, res, next) => {
	if (req.user && req.user.role === "admin") {
		next();
	} else {
		return res.status(403).json({ message: "Access denied - Admin only" });
	}
};

export const vendorRoute = (req, res, next) => {
	if (req.user?.role === "admin") return next();
	if (req.user?.role === "vendor") {
	if (req.user.role === "vendor" && req.user.sellerStatus === "suspended" && req.method !== "GET") {
		return res.status(403).json({ message: "Your seller account is suspended" });
	}
		return next();
	}
	return res.status(403).json({ message: "Access denied - Vendor only" });
};

// like protectRoute, but never rejects: sets req.user when a valid token is present
export const optionalAuth = async (req, res, next) => {
    try {
        const accessToken = req.cookies.accessToken;
        if (accessToken) {
            const decoded = jwt.verify(accessToken, process.env.ACCESS_TOKEN_SECRET);
            req.user = await User.findById(decoded.userId).select("-password");
        }
    } catch (error) {
        // expired / invalid token -> treat as a guest
    }
    next();
};