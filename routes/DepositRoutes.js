
const express = require("express");

const {
    generateDepositAccount,
    confirmDeposit,
    getDepositHistory,
} = require("../controller/DepositController");

const {
    getWalletBalance,
} = require("../controller/AccountController");

const {
    protect,
} = require("../middleware/AuthMiddleware");

const router = express.Router();

// ==================================================
// PROTECTED WALLET ROUTES
// ==================================================

// Initialize Paystack deposit
router.post(
    "/deposit-account",
    protect,
    generateDepositAccount
);

// Verify Paystack payment and credit coins
router.post(
    "/confirm",
    protect,
    confirmDeposit
);

// Get deposit history
router.get(
    "/deposit-history",
    protect,
    getDepositHistory
);

// Get wallet balance
router.get(
    "/balance",
    protect,
    getWalletBalance
);

module.exports = router;
