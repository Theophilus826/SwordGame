
const mongoose = require("mongoose");

// ============================================
// PLAYER SUB-SCHEMA
// ============================================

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
  },
  {
    _id: true,
  }
);

// ============================================
// TOURNAMENT TEAM SCHEMA
// ============================================

const tournamentTeamSchema = new mongoose.Schema(
  {
    // Tournament Reference
    tournament: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tournament",
      required: true,
    },

    // Team Information
    teamName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    teamLogo: {
      type: String,
      default: "",
    },

    // Captain Information
    captain: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    captainName: {
      type: String,
      required: true,
      trim: true,
    },

    captainPhone: {
      type: String,
      required: true,
      trim: true,
    },

    referralCode: {
      type: String,
      trim: true,
      maxlength: 64,
      default: "",
    },

    // Team Players
    players: {
      type: [playerSchema],
      validate: {
        validator: function (players) {
          return players.length >= 5 && players.length <= 7;
        },
        message:
          "A team must have between 5 and 7 registered players.",
      },
    },

    // Registration Information
    registrationNumber: {
      type: String,
      trim: true,
      default: null,
    },

    // Registration Status
    status: {
      type: String,
      enum: [
        "pending",
        "approved",
        "rejected",
        "withdrawn",
      ],
      default: "pending",
    },

    // Payment Information
    paymentStatus: {
      type: String,
      enum: [
        "unpaid",
        "pending",
        "paid",
        "rejected",
        "refunded",
      ],
      default: "unpaid",
    },

    // Approval Information
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    approvedAt: {
      type: Date,
      default: null,
    },

    rejectionReason: {
      type: String,
      default: "",
      trim: true,
    },

    // Permanent club reference
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      default: null,
      index: true,
    },

    // References to permanent player profiles
    registeredPlayers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Player",
      },
    ],


    // User Who Registered The Team
    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// ============================================
// INDEXES
// ============================================

// Prevent duplicate team names in the same tournament.
tournamentTeamSchema.index(
  {
    tournament: 1,
    teamName: 1,
  },
  {
    unique: true,
  }
);

// Prevent one captain from registering multiple teams
// in the same tournament.
tournamentTeamSchema.index(
  {
    tournament: 1,
    captain: 1,
  },
  {
    unique: true,
  }
);

// A permanent club can enter a tournament only once.
tournamentTeamSchema.index(
  {
    tournament: 1,
    team: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      team: { $type: "objectId" },
    },
  }
);

// Ensure registration numbers are unique per tournament.
// Null or missing registration numbers are excluded.
tournamentTeamSchema.index(
  {
    tournament: 1,
    registrationNumber: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      registrationNumber: {
        $type: "string",
      },
    },
  }
);

// ============================================
// EXPORT MODEL
// ============================================

module.exports = mongoose.model(
  "TournamentTeam",
  tournamentTeamSchema
);
