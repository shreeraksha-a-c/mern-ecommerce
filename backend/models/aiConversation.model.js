
import mongoose from "mongoose";


// ==========================================
// RECOMMENDED PRODUCT SNAPSHOT
// ==========================================

const productSnapshotSchema = new mongoose.Schema(
    {
        productId: {
            type: String,
            required: true
        },

        name: {
            type: String,
            required: true
        },

        price: {
            type: Number,
            required: true,
            min: 0
        },

        image: {
            type: String,
            default: ""
        },

        category: {
            type: String,
            default: ""
        },

        genders: {
            type: [String],
            default: []
        },

        genderLabel: {
            type: String,
            default: ""
        },

        stock: {
            type: Number,
            default: 0
        }
    },
    {
        _id: false
    }
);


// ==========================================
// CONVERSATION MESSAGE
// ==========================================

const messageSchema = new mongoose.Schema(
    {
        role: {
            type: String,
            enum: ["user", "assistant"],
            required: true
        },

        text: {
            type: String,
            required: true,
            maxlength: 6000
        },

        products: {
            type: [productSnapshotSchema],
            default: [],
            validate: {
                validator: products => products.length <= 5,
                message: "Too many recommended products."
            }
        },

        fallback: {
            type: Boolean,
            default: false
        },

        recommendationType: {
            type: String,
            enum: [
                "outfit",
                "alternatives",
                "clarification"
            ],
            default: "clarification"
        },

        totalPrice: {
            type: Number,
            min: 0,
            default: null
        },

        createdAt: {
            type: Date,
            default: Date.now
        }
    }
);


// ==========================================
// PRIVATE AI CONVERSATION
// ==========================================

const aiConversationSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true
        },

        title: {
            type: String,
            trim: true,
            maxlength: 100,
            default: "New conversation"
        },

        messages: {
            type: [messageSchema],
            default: [],
            validate: {
                validator: messages => messages.length <= 100,
                message: "Conversation message limit reached."
            }
        },

        context: {
            type: mongoose.Schema.Types.Mixed,
            default: () => ({})
        },

        revision: {
            type: Number,
            default: 0
        }
    },
    {
        timestamps: true
    }
);


// Efficient user-specific history retrieval.

aiConversationSchema.index({
    userId: 1,
    updatedAt: -1
});


const AIConversation = mongoose.model(
    "AIConversation",
    aiConversationSchema
);

export default AIConversation;
