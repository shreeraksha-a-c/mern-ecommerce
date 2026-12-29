
import express from "express";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import cors from "cors";
import path from "path";

import authRoutes from "./routes/auth.route.js";
import productRoutes from "./routes/product.route.js";
import cartRoutes from "./routes/cart.route.js";
import couponRoutes from "./routes/coupon.route.js";
import paymentRoutes from "./routes/payment.route.js";
import analyticsRoutes from "./routes/analytics.route.js";
import orderRoutes from "./routes/order.route.js";
import wishlistRoutes from "./routes/wishlist.route.js";
import userRoutes from "./routes/user.route.js";
import categoryRoutes from "./routes/category.route.js";

import aiRoutes from "./routes/ai.route.js";

import aiConversationRoutes
    from "./routes/aiConversation.route.js";

import { connectDB } from "./lib/db.js";


dotenv.config();


const app = express();

const PORT = process.env.PORT || 5000;

const __dirname = path.resolve();


// ==========================================
// MIDDLEWARE
// ==========================================

app.use(
    cors({
        origin: "http://localhost:5173",
        credentials: true
    })
);

app.use(
    express.json({
        limit: "10mb"
    })
);

app.use(cookieParser());


// ==========================================
// EXISTING APPLICATION ROUTES
// ==========================================

app.use("/api/auth", authRoutes);

app.use("/api/products", productRoutes);

app.use("/api/cart", cartRoutes);

app.use("/api/coupons", couponRoutes);

app.use("/api/payments", paymentRoutes);

app.use("/api/analytics", analyticsRoutes);

app.use("/api/orders", orderRoutes);

app.use("/api/wishlist", wishlistRoutes);

app.use("/api/users", userRoutes);

app.use("/api/categories", categoryRoutes);


// ==========================================
// PUBLIC AI SHOPPING ASSISTANT
// ==========================================

app.use("/api/ai", aiRoutes);


// ==========================================
// PRIVATE CUSTOMER AI HISTORY
// ==========================================

app.use(
    "/api/ai/conversations",
    aiConversationRoutes
);


// ==========================================
// PRODUCTION FRONTEND
// ==========================================

if (process.env.NODE_ENV === "production") {

    app.use(
        express.static(
            path.join(__dirname, "/frontend/dist")
        )
    );

    app.get("*", (req, res) => {

        res.sendFile(
            path.resolve(
                __dirname,
                "frontend",
                "dist",
                "index.html"
            )
        );

    });

}


// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {

    console.log(
        "Server is running on http://localhost:" + PORT
    );

    console.log(
        "Wardrobe AI API available at /api/ai"
    );

    console.log(
        "Private AI history API available at " +
        "/api/ai/conversations"
    );

    connectDB();

});
