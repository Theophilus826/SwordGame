
const asyncHandler = require("express-async-handler");
const axios = require("axios");
const crypto = require("crypto");
const User = require("../models/UserModels");
const CoinTransaction = require("../models/CoinTransaction");
const { updateCoins } = require("./AccountController");
const { NAIRA_PER_COIN } = require("../utils/coinConversion");

const paystack = axios.create({
    baseURL: "https://api.paystack.co",
    timeout: 15000,
    headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
    },
});

// Initialize wallet funding
const initializeWalletFunding = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const { amount } = req.body;

    if (
        typeof amount !== "number" ||
        !Number.isSafeInteger(amount) ||
        amount < 100
    ) {
        return res.status(400).json({
            message: "Enter a valid amount of at least ₦100",
        });
    }

    if (!process.env.PAYSTACK_SECRET_KEY) {
        return res.status(500).json({
            message: "Payment service is not configured",
        });
    }

    const user = await User.findById(userId);

    if (!user) {
        return res.status(404).json({ message: "User not found" });
    }

    if (!user.email) {
        return res.status(400).json({
            message: "Add an email address before funding your wallet",
        });
    }

    const reference = `coin_${crypto.randomUUID()}`;
    const amountInKobo = amount * 100;

    const response = await paystack.post("/transaction/initialize", {
        email: user.email,
        amount: String(amountInKobo),
        currency: "NGN",
        reference,
        metadata: {
            userId: String(user._id),
            purpose: "wallet_funding",
            nairaAmount: amount,
        },
    });

    if (!response.data.status) {
        return res.status(502).json({
            message: "Could not initialize payment",
        });
    }

    res.status(200).json({
        authorizationUrl: response.data.data.authorization_url,
        reference: response.data.data.reference,
        amount,
        currency: "NGN",
    });
});

// Verify payment and credit coins once
const verifyWalletFunding = asyncHandler(async (req, res) => {
    const { reference } = req.body;

    if (
        typeof reference !== "string" ||
        !/^coin_[a-f0-9-]{36}$/i.test(reference)
    ) {
        return res.status(400).json({
            message: "Invalid payment reference",
        });
    }

    // Never trust an amount or userId supplied by the frontend.
    const existing = await CoinTransaction.findOne({
        type: "PAYSTACK_FUNDING",
        description: `Paystack funding ${reference}`,
    });

    if (existing) {
        const user = await User.findById(req.user.id).select("coins");

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        // Prevent another user from querying someone else's payment.
        if (String(existing.user) !== String(req.user.id)) {
            return res.status(403).json({
                message: "Payment does not belong to this account",
            });
        }

        return res.json({
            success: true,
            alreadyCredited: true,
            coins: user.coins,
        });
    }

    const response = await paystack.get(
        `/transaction/verify/${encodeURIComponent(reference)}`
    );

    const payment = response.data.data;

    if (
        !response.data.status ||
        payment.status !== "success" ||
        payment.currency !== "NGN"
    ) {
        return res.status(400).json({
            message: "Payment has not been confirmed",
        });
    }

    // Verify ownership, expected amount and purpose against the
    // metadata originally sent during initialization.
    if (
        String(payment.metadata?.userId) !== String(req.user.id) ||
        payment.metadata?.purpose !== "wallet_funding" ||
        !Number.isSafeInteger(payment.metadata?.nairaAmount) ||
        payment.amount !== payment.metadata.nairaAmount * 100
    ) {
        return res.status(400).json({
            message: "Payment details do not match",
        });
    }

    const coins = payment.metadata.nairaAmount / NAIRA_PER_COIN;

    if (!Number.isSafeInteger(coins) || coins <= 0) {
        return res.status(400).json({
            message: "Invalid coin conversion",
        });
    }

    // Atomic increment and a unique payment record are recommended
    // for production to prevent duplicate webhook/callback credits.
    const result = await updateCoins({
        userId: req.user.id,
        amount: coins,
        type: "PAYSTACK_FUNDING",
        description: `Paystack funding ${reference}`,
    });

    res.json({
        success: true,
        message: "Wallet funded successfully",
        coins: result.coins,
        transaction: result.transaction,
    });
});


const handlePaystackWebhook = asyncHandler(async (req, res) => {
    // 1. Authenticate the GameChat forwarding server
    const receivedSecret = req.get("x-gamechat-webhook-secret");
    const expectedSecret = process.env.GAMECHAT_WEBHOOK_SECRET;

    if (
        !receivedSecret ||
        !expectedSecret ||
        receivedSecret.length !== expectedSecret.length ||
        !crypto.timingSafeEqual(
            Buffer.from(receivedSecret),
            Buffer.from(expectedSecret)
        )
    ) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized webhook",
        });
    }

    // 2. Extract the original Paystack reference
    const reference = req.body?.data?.reference;

    if (typeof reference !== "string" || !reference.trim()) {
        return res.status(400).json({
            success: false,
            message: "Missing payment reference",
        });
    }

    // 3. Verify the transaction directly with Paystack.
    // Never rely only on the forwarded webhook payload.
    const response = await paystack.get(
        `/transaction/verify/${encodeURIComponent(reference)}`
    );

    const payment = response.data?.data;

    if (
        !response.data?.status ||
        !payment ||
        payment.status !== "success" ||
        payment.currency !== "NGN"
    ) {
        return res.status(400).json({
            success: false,
            message: "Paystack payment verification failed",
        });
    }

    // 4. Validate the original payment metadata
    const userId = payment.metadata?.userId;
    const nairaAmount = payment.metadata?.nairaAmount;

    if (
        !userId ||
        payment.metadata?.purpose !== "wallet_funding" ||
        !Number.isSafeInteger(nairaAmount) ||
        nairaAmount < 100 ||
        payment.amount !== nairaAmount * 100
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid wallet funding details",
        });
    }

    // 5. Convert the verified amount to coins
    const coins = nairaAmount / NAIRA_PER_COIN;

    if (!Number.isSafeInteger(coins) || coins <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid coin conversion",
        });
    }

    // 6. Check whether this payment was already credited
    const description = `Paystack funding ${reference}`;

    const existing = await CoinTransaction.findOne({
        type: "PAYSTACK_FUNDING",
        description,
    });

    if (existing) {
        return res.status(200).json({
            success: true,
            message: "Payment already credited",
            alreadyCredited: true,
        });
    }

    // 7. Credit the correct user's wallet
    const user = await User.findById(userId);

    if (!user) {
        return res.status(404).json({
            success: false,
            message: "Wallet owner not found",
        });
    }

    const result = await updateCoins({
        userId,
        amount: coins,
        type: "PAYSTACK_FUNDING",
        description,
    });

    console.log("✅ GAMECHAT WALLET CREDITED:", {
        reference,
        userId,
        nairaAmount,
        coins,
    });

    return res.status(200).json({
        success: true,
        message: "Wallet funded successfully",
        reference,
        coins,
        transaction: result.transaction,
    });
});


module.exports = {
    initializeWalletFunding,
    verifyWalletFunding,
    handlePaystackWebhook,
};
