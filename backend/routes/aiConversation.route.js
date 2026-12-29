
import express from "express";

import {
    protectRoute
} from "../middleware/auth.middleware.js";

import {
    createConversation,
    getConversations,
    getConversation,
    deleteConversation,
    sendConversationMessage
} from "../controllers/aiConversation.controller.js";


const router = express.Router();


// ==========================================
// CUSTOMER ROLE PROTECTION
// ==========================================

const customerOnly = (req, res, next) => {

    if (req.user?.role !== "customer") {

        return res.status(403).json({

            success: false,

            message:
                "This feature is available to customers only."

        });

    }

    next();

};


// ==========================================
// BASIC PER-USER RATE LIMIT
// ==========================================

const limits = new Map();

const WINDOW_MS = 60000;

const MAX_REQUESTS = 10;

const MAX_TRACKED_USERS = 5000;


const conversationRateLimiter = (req, res, next) => {

    const key = String(req.user._id);

    const now = Date.now();

    let entry = limits.get(key);

    if (!entry || now >= entry.resetAt) {

        if (
            !entry &&
            limits.size >= MAX_TRACKED_USERS
        ) {

            return res.status(503).json({

                success: false,

                message: "Wardrobe AI is currently busy."

            });

        }

        entry = {

            count: 0,

            resetAt: now + WINDOW_MS

        };

        limits.set(key, entry);

    }

    if (entry.count >= MAX_REQUESTS) {

        res.setHeader(
            "Retry-After",
            Math.max(
                1,
                Math.ceil(
                    (entry.resetAt - now) / 1000
                )
            )
        );

        return res.status(429).json({

            success: false,

            message:
                "You've sent several requests recently. " +
                "Please wait a moment."

        });

    }

    entry.count += 1;

    next();

};


const cleanupTimer = setInterval(() => {

    const now = Date.now();

    for (const [key, entry] of limits) {

        if (now >= entry.resetAt) {

            limits.delete(key);

        }

    }

}, WINDOW_MS);

cleanupTimer.unref();


// ==========================================
// AUTHENTICATION
// ==========================================

router.use(protectRoute, customerOnly);


// ==========================================
// PRIVATE CONVERSATION ROUTES
// ==========================================

router.post(
    "/",
    conversationRateLimiter,
    createConversation
);

router.get(
    "/",
    getConversations
);

router.get(
    "/:id",
    getConversation
);

router.post(
    "/:id/messages",
    conversationRateLimiter,
    sendConversationMessage
);

router.delete(
    "/:id",
    deleteConversation
);


export default router;
