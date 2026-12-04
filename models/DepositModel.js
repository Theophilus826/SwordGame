
const mongoose = require("mongoose");

const depositSchema = new mongoose.Schema(
    {
        // =========================
        // USER
        // =========================
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },

        // =========================
        // AMOUNTS
        // =========================
        amount: {
            type: Number,
            default: 0,
        },

        expectedAmount: {
            type: Number,
            required: true,
            min: 500,
        },

        creditedCoins: {
            type: Number,
            default: 0,
            min: 0,
        },

        currency: {
            type: String,
            default: "NGN",
            enum: ["NGN"],
        },

        // =========================
        // PAYMENT METHOD
        // =========================
        method: {
            type: String,
            enum: ["paystack"],
            default: "paystack",
            required: true,
        },

        provider: {
            type: String,
            enum: ["paystack"],
            default: "paystack",
            required: true,
        },

        // =========================
        // PAYMENT STATUS
        // =========================
        status: {
            type: String,
            enum: [
                "PENDING",
                "PROCESSING",
                "COMPLETED",
                "FAILED",
            ],
            default: "PENDING",
            index: true,
        },

        // =========================
        // PAYSTACK REFERENCES
        // =========================
        reference: {
            type: String,
            required: true,
            unique: true,
            index: true,
        },

        transactionReference: {
            type: String,
            default: "",
        },

        // =========================
        // PAYSTACK CHECKOUT
        // =========================
        authorizationUrl: {
            type: String,
            default: "",
        },

        accessCode: {
            type: String,
            default: "",
        },

        // =========================
        // PAYMENT RESPONSE
        // =========================
        paymentData: {
            type: mongoose.Schema.Types.Mixed,
            default: null,
        },

        // =========================
        // ERROR TRACKING
        // =========================
        failureReason: {
            type: String,
            default: "",
        },

        // =========================
        // TIMING
        // =========================
        paidAt: {
            type: Date,
            default: null,
        },

        expiresAt: {
            type: Date,
            default: null,
            index: true,
        },
    },
    {
        timestamps: true,
    }
);

// =========================
// INDEXES
// =========================

// User deposit history
depositSchema.index({
    user: 1,
    createdAt: -1,
});

// Prevent duplicate Paystack transactions
depositSchema.index(
    { transactionReference: 1 },
    {
        unique: true,
        partialFilterExpression: {
            transactionReference: { $type: "string", $gt: "" },
        },
    }
);

// =========================
// EXPIRY HELPER
// =========================

depositSchema.methods.isExpired = function () {
    return (
        this.expiresAt &&
        new Date() > this.expiresAt
    );
};

module.exports = mongoose.model(
    "Deposit",
    depositSchema
);
