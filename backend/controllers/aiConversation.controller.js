
import mongoose from "mongoose";

import AIConversation from "../models/aiConversation.model.js";


// ==========================================
// CONFIGURATION
// ==========================================

const MAX_MESSAGES = 100;

const MAX_HISTORY_MESSAGES = 8;

const MAX_CONVERSATIONS = 100;

const MAX_QUESTION_LENGTH = 1000;

const AI_TIMEOUT = 15000;


const getAIServiceURL = () =>
    (
        process.env.AI_SERVICE_URL ||
        "http://127.0.0.1:8000"
    ).replace(/\/+$/, "");


// ==========================================
// COMMON UTILITIES
// ==========================================

const validConversationId = id =>
    mongoose.isObjectIdOrHexString(id);


const ownerFilter = req => ({
    _id: req.params.id,
    userId: req.user._id
});


const notFound = res =>
    res.status(404).json({
        success: false,
        message: "Conversation not found."
    });


const serverError = (res, error) => {

    console.error(
        "AI conversation error:",
        error.name
    );

    return res.status(500).json({
        success: false,
        message: "Unable to process your conversation."
    });

};


// ==========================================
// SAFE PRODUCT SNAPSHOTS
// ==========================================

const createProductSnapshots = products => {

    if (!Array.isArray(products)) {
        return [];
    }

    const seen = new Set();

    return products
        .filter(product => {

            if (
                !product ||
                !product.productId ||
                typeof product.name !== "string" ||
                typeof product.price !== "number" ||
                !Number.isFinite(product.price) ||
                product.price < 0
            ) {
                return false;
            }

            const id = String(product.productId);

            if (seen.has(id)) {
                return false;
            }

            seen.add(id);

            return true;

        })
        .slice(0, 5)
        .map(product => ({

            productId: String(product.productId),

            name: product.name.slice(0, 300),

            price: product.price,

            image:
                typeof product.image === "string"
                    ? product.image.slice(0, 2000)
                    : "",

            category:
                typeof product.category === "string"
                    ? product.category.slice(0, 100)
                    : "",

            genders: Array.isArray(product.genders)
                ? product.genders.filter(
                    gender =>
                        typeof gender === "string"
                ).slice(0, 5)
                : [],

            genderLabel:
                typeof product.genderLabel === "string"
                    ? product.genderLabel.slice(0, 100)
                    : "",

            stock: Math.max(
                0,
                Number(product.stock) || 0
            )

        }));

};


// ==========================================
// CREATE CONVERSATION
// ==========================================

export const createConversation = async (req, res) => {

    try {

        const count =
            await AIConversation.countDocuments({
                userId: req.user._id
            });

        if (count >= MAX_CONVERSATIONS) {

            return res.status(409).json({
                success: false,
                message:
                    "Your saved chat limit has been reached. " +
                    "Please delete an older conversation."
            });

        }

        const conversation =
            await AIConversation.create({

                userId: req.user._id,

                title: "New conversation",

                messages: []

            });

        return res.status(201).json({
            success: true,
            conversation
        });

    } catch (error) {

        return serverError(res, error);

    }

};


// ==========================================
// GET USER'S CONVERSATION HISTORY
// ==========================================

export const getConversations = async (req, res) => {

    try {

        const conversations =
            await AIConversation.find({

                userId: req.user._id

            })
            .select("_id title createdAt updatedAt")
            .sort({ updatedAt: -1 })
            .limit(MAX_CONVERSATIONS)
            .lean();

        return res.json({

            success: true,

            conversations

        });

    } catch (error) {

        return serverError(res, error);

    }

};


// ==========================================
// GET ONE PRIVATE CONVERSATION
// ==========================================

export const getConversation = async (req, res) => {

    try {

        if (!validConversationId(req.params.id)) {
            return notFound(res);
        }

        const conversation =
            await AIConversation.findOne(
                ownerFilter(req)
            )
            .select("-context")
            .lean();

        if (!conversation) {
            return notFound(res);
        }

        return res.json({

            success: true,

            conversation

        });

    } catch (error) {

        return serverError(res, error);

    }

};


// ==========================================
// DELETE PRIVATE CONVERSATION
// ==========================================

export const deleteConversation = async (req, res) => {

    try {

        if (!validConversationId(req.params.id)) {
            return notFound(res);
        }

        const deleted =
            await AIConversation.findOneAndDelete(
                ownerFilter(req)
            );

        if (!deleted) {
            return notFound(res);
        }

        return res.json({

            success: true,

            message: "Conversation deleted."

        });

    } catch (error) {

        return serverError(res, error);

    }

};


// ==========================================
// SEND MESSAGE AND SAVE AI RESPONSE
// ==========================================

export const sendConversationMessage = async (req, res) => {

    try {

        if (!validConversationId(req.params.id)) {
            return notFound(res);
        }

        const query = req.body?.query;

        if (
            typeof query !== "string" ||
            !query.trim() ||
            query.length > MAX_QUESTION_LENGTH
        ) {

            return res.status(400).json({

                success: false,

                message: "Please enter a valid shopping question."

            });

        }

        const question = query.trim();

        // Verify ownership before contacting AI.

        const conversation =
            await AIConversation.findOne(
                ownerFilter(req)
            ).lean();

        if (!conversation) {
            return notFound(res);
        }

        if (
            conversation.messages.length + 2 >
            MAX_MESSAGES
        ) {

            return res.status(409).json({

                success: false,

                message:
                    "This conversation has reached its limit. " +
                    "Please start a new chat."

            });

        }

        // Use server-stored history rather than
        // trusting private history from the browser.

        const history = conversation.messages
            .slice(-MAX_HISTORY_MESSAGES)
            .map(message => ({

                role: message.role,

                text: message.text

            }));

        const previousAssistant =
            [...conversation.messages]
                .reverse()
                .find(message =>
                    message.role === "assistant" &&
                    message.products?.length > 0
                );

        // Forward bounded conversation context.

        const response = await fetch(

            `${getAIServiceURL()}/customer/ask`,

            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({

                    query: question,

                    history,

                    previous_products:
                        previousAssistant?.products || [],

                    previous_total:
                        previousAssistant?.totalPrice ?? null,

                    context:
                        conversation.context || {},

                    in_stock: true

                }),

                signal: AbortSignal.timeout(AI_TIMEOUT)

            }

        );

        const data = await response.json();

        if (
            !response.ok ||
            !data.success ||
            typeof data.answer !== "string" ||
            !data.answer.trim() ||
            data.answer.length > 6000
        ) {

            return res.status(502).json({

                success: false,

                message:
                    "Wardrobe AI is temporarily unavailable. " +
                    "Please try again shortly."

            });

        }

        const validTypes = new Set([
            "outfit",
            "alternatives",
            "clarification"
        ]);

        const recommendationType =
            validTypes.has(data.recommendation_type)
                ? data.recommendation_type
                : "clarification";

        const userMessage = {

            role: "user",

            text: question,

            products: [],

            createdAt: new Date()

        };

        const assistantMessage = {

            role: "assistant",

            text: data.answer,

            products: createProductSnapshots(
                data.products
            ),

            fallback: Boolean(data.fallback),

            recommendationType,

            totalPrice:
                typeof data.total_price === "number" &&
                Number.isFinite(data.total_price) &&
                data.total_price >= 0
                    ? data.total_price
                    : null,

            createdAt: new Date()

        };

        // Automatically title the first conversation.

        const title =
            conversation.messages.length === 0
                ? question.slice(0, 80)
                : conversation.title;

        // Atomic update with revision checking.
        // Prevent concurrent requests from
        // overwriting or mixing conversation turns.

        const updated =
            await AIConversation.findOneAndUpdate(

                {
                    ...ownerFilter(req),

                    revision: conversation.revision
                },

                {
                    $push: {

                        messages: {

                            $each: [
                                userMessage,
                                assistantMessage
                            ]

                        }

                    },

                    $set: {

                        title,

                        context:
                            data.context &&
                            typeof data.context === "object" &&
                            !Array.isArray(data.context)
                                ? data.context
                                : conversation.context || {}

                    },

                    $inc: {

                        revision: 1

                    }

                },

                {
                    new: true,

                    runValidators: true
                }

            ).select("-context");

        if (!updated) {

            return res.status(409).json({

                success: false,

                message:
                    "This conversation was changed or deleted. " +
                    "Please reopen it or start a new chat."

            });

        }

        return res.json({

            success: true,

            conversation: updated,

            answer: assistantMessage.text,

            products: assistantMessage.products,

            fallback: assistantMessage.fallback,

            recommendation_type:
                assistantMessage.recommendationType,

            total_price:
                assistantMessage.totalPrice,

            timings: data.timings || {}

        });

    } catch (error) {

        if (
            error.name === "TimeoutError" ||
            error.name === "AbortError"
        ) {

            return res.status(504).json({

                success: false,

                message:
                    "My styling service is taking longer " +
                    "than usual. Please try again."

            });

        }

        return serverError(res, error);

    }

};
