
const mongoose = require("mongoose");

const coinTransactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    amount: {
      type: Number,
      required: true, // Positive for credit, negative for debit
    },

    type: {
      type: String,
      enum: [
        "LOGIN",
        "ADMIN_CREDIT",
        "ADMIN_DEBIT",
        "PURCHASE",
        "REWARD",
        "TRANSFER_SENT",
        "TRANSFER_RECEIVED",
        "REFUND",

        // Deposits
        "DEPOSIT",

        // Game transactions
        "GAME_POT",
        "GAME_PAYOUT",
        "GAME_WIN",
        "GAME_RETURN",
        "GAME_BET",
        "GAME_REFUND",
        "TOURNAMENT_REGISTRATION",
      ],
      required: true,
    },

    description: {
      type: String,
    },

    // Balance before transaction
    balanceBefore: {
      type: Number,
      required: true,
    },

    // Balance after transaction
    balanceAfter: {
      type: Number,
      required: true,
    },

    // Admin or system user responsible for the transaction
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },

    // Payment ID, order ID, admin action ID, etc.
    referenceId: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate deposit transactions using the same referenceId
coinTransactionSchema.index(
  { referenceId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      type: "DEPOSIT",
      referenceId: { $type: "string" },
    },
  }
);

module.exports = mongoose.model(
  "CoinTransaction",
  coinTransactionSchema
);
