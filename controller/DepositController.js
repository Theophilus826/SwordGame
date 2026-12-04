
const asyncHandler = require("express-async-handler");
const axios = require("axios");
const crypto = require("crypto");

const Deposit = require("../models/DepositModel");
const User = require("../models/UserModels");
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

const getUserId = (req) => {
    const userId = req.user?.id || req.user?._id;

    if (!userId) {
        throw new Error("User not authenticated");
    }

    return userId;
};

// ============================================================
// INITIALIZE PAYSTACK DEPOSIT
// ============================================================

const generateDepositAccount = asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const { amount } = req.body;

    if (!process.env.PAYSTACK_SECRET_KEY) {
        return res.status(500).json({
            success: false,
            message: "Paystack is not configured",
        });
    }

    if (
        typeof amount !== "number" ||
        !Number.isSafeInteger(amount) ||
        amount < 500
    ) {
        return res.status(400).json({
            success: false,
            message: "Minimum deposit is ₦500",
        });
    }

    if (!Number.isSafeInteger(amount * 100)) {
        return res.status(400).json({
            success: false,
            message: "Invalid deposit amount",
        });
    }

    const user = await User.findById(userId);

    if (!user) {
        return res.status(404).json({
            success: false,
            message: "User not found",
        });
    }

    if (!user.email) {
        return res.status(400).json({
            success: false,
            message: "Add an email address before depositing",
        });
    }

    const reference = `deposit_${crypto.randomUUID()}`;

    // Create pending deposit
    const deposit = await Deposit.create({
        user: userId,
        expectedAmount: amount,
        amount: 0,
        method: "paystack",
        reference,
        paymentReference: "",
        bankName: "Paystack",
        accountName: "Paystack Checkout",
        accountNumber: "",
        paymentLink: "",
        status: "PENDING",
        reviewStatus: "NONE",
    });

    try {
        const response = await paystack.post(
            "/transaction/initialize",
            {
                email: user.email,
                amount: String(amount * 100),
                currency: "NGN",
                reference,
                channels: ["bank_transfer"],
                metadata: {
                    userId: String(userId),
                    depositId: String(deposit._id),
                    purpose: "wallet_deposit",
                    nairaAmount: amount,
                },
            }
        );

        if (!response.data?.status) {
            throw new Error("Paystack initialization failed");
        }

        return res.status(201).json({
            success: true,
            message: "Deposit initialized successfully",
            authorizationUrl:
                response.data.data.authorization_url,
            accessCode: response.data.data.access_code,
            reference: response.data.data.reference,
            deposit,
        });

    } catch (error) {
        await Deposit.deleteOne({ _id: deposit._id });

        console.error(
            "PAYSTACK INITIALIZATION ERROR:",
            error.response?.data || error.message
        );

        return res.status(502).json({
            success: false,
            message: "Could not initialize Paystack payment",
        });
    }
});

// ============================================================
// VERIFY PAYSTACK DEPOSIT
// ============================================================

const confirmDeposit = asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const { reference } = req.body;

    if (
        typeof reference !== "string" ||
        !/^deposit_[a-f0-9-]{36}$/i.test(reference)
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid payment reference",
        });
    }

    // Find deposit belonging to authenticated user
    const deposit = await Deposit.findOne({
        reference,
        user: userId,
    });

    if (!deposit) {
        return res.status(404).json({
            success: false,
            message: "Deposit not found",
        });
    }

    // Already credited
    if (deposit.status === "COMPLETED") {
        const user = await User.findById(userId).select("coins");

        return res.status(200).json({
            success: true,
            alreadyCredited: true,
            message: "Deposit already completed",
            coins: user?.coins || 0,
            deposit,
        });
    }

    if (deposit.status === "PROCESSING") {
        return res.status(409).json({
            success: false,
            message: "Deposit is currently being processed",
        });
    }

    if (deposit.status === "FAILED") {
        return res.status(400).json({
            success: false,
            message: "This deposit has failed",
        });
    }

    // Verify directly with Paystack
    let payment;

    try {
        const response = await paystack.get(
            `/transaction/verify/${encodeURIComponent(reference)}`
        );

        if (!response.data?.status) {
            return res.status(400).json({
                success: false,
                message: "Could not verify payment",
            });
        }

        payment = response.data.data;

    } catch (error) {
        console.error(
            "PAYSTACK VERIFICATION ERROR:",
            error.response?.data || error.message
        );

        return res.status(502).json({
            success: false,
            message: "Payment verification failed",
        });
    }

    // Validate successful payment
    if (
        payment.status !== "success" ||
        payment.currency !== "NGN" ||
        payment.reference !== reference
    ) {
        return res.status(400).json({
            success: false,
            message: "Payment has not been confirmed",
        });
    }

    // Validate metadata
    const metadata = payment.metadata || {};

    if (
        String(metadata.userId) !== String(userId) ||
        String(metadata.depositId) !== String(deposit._id) ||
        metadata.purpose !== "wallet_deposit"
    ) {
        return res.status(400).json({
            success: false,
            message: "Payment ownership validation failed",
        });
    }

    // Validate amount against original deposit
    const expectedKobo = deposit.expectedAmount * 100;

    if (
        payment.amount !== expectedKobo ||
        metadata.nairaAmount !== deposit.expectedAmount
    ) {
        return res.status(400).json({
            success: false,
            message: "Payment amount does not match deposit",
        });
    }

    // Convert Naira into coins
    const coins = deposit.expectedAmount / NAIRA_PER_COIN;

    if (
        !Number.isSafeInteger(coins) ||
        coins <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid coin conversion",
        });
    }

    // Atomic claim: only one verification can process this deposit
    const claimedDeposit = await Deposit.findOneAndUpdate(
        {
            _id: deposit._id,
            user: userId,
            status: "PENDING",
        },
        {
            $set: {
                status: "PROCESSING",
                paymentReference: reference,
            },
        },
        { new: true }
    );

    if (!claimedDeposit) {
        const latest = await Deposit.findById(deposit._id);

        return res.status(409).json({
            success: false,
            message: "Deposit is already being processed",
            status: latest?.status,
        });
    }

    try {
        // Credit user's coins
        const result = await updateCoins({
            userId: String(userId),
            amount: coins,
            type: "DEPOSIT",
            description: `Paystack deposit ${reference}`,
        });

        // Mark deposit as completed
        claimedDeposit.status = "COMPLETED";
        claimedDeposit.reviewStatus = "APPROVED";
        claimedDeposit.amount = deposit.expectedAmount;

        await claimedDeposit.save();

        // Notify connected user
        if (req.io) {
            req.io.to(String(userId)).emit("wallet:update", {
                coins: result.coins,
                depositId: claimedDeposit._id,
                status: "COMPLETED",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Deposit completed successfully",
            coins: result.coins,
            creditedCoins: coins,
            deposit: claimedDeposit,
            transaction: result.transaction,
        });

    } catch (error) {
        console.error("DEPOSIT CREDIT ERROR:", error);

        // Allow retry if coin credit failed.
        // Do not reset if credit may already have succeeded.
        return res.status(500).json({
            success: false,
            message: "Payment verified but wallet processing requires attention",
            reference,
        });
    }
});

// ============================================================
// GET USER DEPOSIT HISTORY
// ============================================================

const getDepositHistory = asyncHandler(async (req, res) => {
    const userId = getUserId(req);

    const deposits = await Deposit.find({
        user: userId,
    }).sort({
        createdAt: -1,
    });

    return res.status(200).json({
        success: true,
        deposits,
    });
});

module.exports = {
    generateDepositAccount,
    confirmDeposit,
    getDepositHistory,
};
