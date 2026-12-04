
const mongoose = require("mongoose");

const playerSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    phone: {
      type: String,
      trim: true,
      default: "",
    },

    dateOfBirth: {
      type: Date,
      default: null,
    },

    jerseyNumber: {
      type: Number,
      min: 1,
      max: 99,
      default: null,
    },

    position: {
      type: String,
      enum: [
        "goalkeeper",
        "defender",
        "midfielder",
        "forward",
        "utility",
      ],
      default: "utility",
    },

    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },

    registrationNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },

    registrationStatus: {
      type: String,
      enum: [
        "active",
        "suspended",
        "inactive",
      ],
      default: "active",
    },

    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    photo: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate active jersey numbers within the same team.
playerSchema.index(
  { team: 1, jerseyNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      jerseyNumber: { $type: "number" },
      registrationStatus: "active",
    },
  }
);

// Optimize player searches by team and name.
playerSchema.index({ team: 1, fullName: 1 });

module.exports = mongoose.model("Player", playerSchema);
