const mongoose = require("mongoose");

const playerTransferSchema = new mongoose.Schema(
  {
    player: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Player",
      required: true,
      index: true,
    },

    fromTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },

    toTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },

    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    requesterRole: {
      type: String,
      enum: ["manager", "coach"],
      required: true,
    },

    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },

    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "cancelled"],
      default: "pending",
      index: true,
    },

    transferNumber: {
      type: String,
      unique: true,
      sparse: true,
    },

    requesterTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
    },

    decisionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    decisionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },

    completedAt: {
      type: Date,
      default: null,
    },

    eligibilitySnapshot: {
      eligible: {
        type: Boolean,
        default: null,
      },
      notes: [String],
    },
  },
  { timestamps: true },
);

// Prevent two pending transfers for the same player.
playerTransferSchema.index(
  { player: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
  },
);

module.exports = mongoose.model("PlayerTransfer", playerTransferSchema);
