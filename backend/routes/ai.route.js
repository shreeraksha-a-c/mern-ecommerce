
import express from "express";

import {
    askCustomerAI,
    checkAIHealth
} from "../controllers/ai.controller.js";

const router = express.Router();


// ==========================================
// BASIC AI RATE LIMITING
// ==========================================

const requestLimits = new Map();

const WINDOW_MS = 60 * 1000;

const MAX_REQUESTS = 10;

const MAX_TRACKED_CLIENTS = 5000;


const aiRateLimiter = (req, res, next) => {

    const now = Date.now();

    const clientKey =
        req.ip ||
        req.socket.remoteAddress ||
        "unknown";

    let entry = requestLimits.get(clientKey);

    if (!entry || now >= entry.resetAt) {

        if (
            !entry &&
            requestLimits.size >= MAX_TRACKED_CLIENTS
        ) {

            return res.status(503).json({

                success: false,

                message: "Wardrobe AI is busy. Please try again shortly.",

                products: []

            });

        }

        entry = {

            count: 0,

            resetAt: now + WINDOW_MS

        };

        requestLimits.set(clientKey, entry);

    }

    if (entry.count >= MAX_REQUESTS) {

        const retryAfter = Math.max(
            1,
            Math.ceil(
                (entry.resetAt - now) / 1000
            )
        );

        res.setHeader(
            "Retry-After",
            retryAfter
        );

        return res.status(429).json({

            success: false,

            message: "You've sent several questions recently. Please wait a moment before continuing.",

            products: []

        });

    }

    entry.count += 1;

    next();

};


// Remove expired rate-limit entries.
const cleanupTimer = setInterval(() => {

    const now = Date.now();

    for (const [key, entry] of requestLimits) {

        if (now >= entry.resetAt) {

            requestLimits.delete(key);

        }

    }

}, WINDOW_MS);

cleanupTimer.unref();


// ==========================================
// PUBLIC CUSTOMER AI ROUTES
// ==========================================

// Guests and registered customers can use this.
router.post(
    "/customer/ask",
    aiRateLimiter,
    askCustomerAI
);


// AI health check.
router.get(
    "/health",
    checkAIHealth
);


export default router;
