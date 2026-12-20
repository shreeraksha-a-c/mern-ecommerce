import express from "express";
import { adminRoute, protectRoute } from "../middleware/auth.middleware.js";
import { getAllUsers, setSellerStatus } from "../controllers/user.controller.js";

const router = express.Router();

router.get("/", protectRoute, adminRoute, getAllUsers);
router.patch("/:id/seller-status", protectRoute, adminRoute, setSellerStatus);

export default router;