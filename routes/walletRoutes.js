const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/AuthMiddleware");

const {
    initializeWalletFunding,
    verifyWalletFunding,
    handlePaystackWebhook,
} = require("../controller/paystackWalletController");

// Existing routes
router.post("/fund", protect, initializeWalletFunding);
router.post("/verify", protect, verifyWalletFunding);

// New webhook route
router.post("/webhook", handlePaystackWebhook);
