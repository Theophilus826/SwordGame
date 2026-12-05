
const mongoose = require("mongoose");

// ============================================
// TOURNAMENT MATCH SCHEMA
// ============================================

const tournamentMatchSchema = new mongoose.Schema(
  {
    // Tournament Reference
    tournament: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tournament",
      required: true,
    },

    // Match Information
    matchNumber: {
      type: Number,
      required: true,
      min: 1,
    },

    round: {
      type: String,
      enum: [
        "preliminary",
        "round_of_16",
        "quarter_final",
        "semi_final",
        "third_place",
        "final",
      ],
      required: true,
    },

    // Teams
    homeTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TournamentTeam",
      default: null,
    },

    awayTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TournamentTeam",
      default: null,
    },

    lineups: [
      {
        team: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "TournamentTeam",
          required: true,
        },
        player: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Player",
          required: true,
        },
      },
    ],

    // Match Scores
    homeScore: {
      type: Number,
      default: 0,
      min: 0,
    },

    awayScore: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Penalty Shootout
    penalties: {
      homeScore: {
        type: Number,
        default: null,
        min: 0,
      },

      awayScore: {
        type: Number,
        default: null,
        min: 0,
      },
    },

    // Match Winner
    winner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TournamentTeam",
      default: null,
    },

    // Match Officials
    referee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Venue
    venue: {
      type: String,
      trim: true,
      default: "",
    },

    // Match Schedule
    scheduledAt: {
      type: Date,
      default: null,
    },

    startedAt: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },

    durationMinutes: {
      type: Number,
      default: 10,
      min: 1,
    },

    // Match Status
    status: {
      type: String,
      enum: [
        "pending",
        "scheduled",
        "live",
        "completed",
        "postponed",
        "cancelled",
        "walkover",
      ],
      default: "pending",
    },

    // Bye Match
    isBye: {
      type: Boolean,
      default: false,
    },

    // Yellow Cards
    homeYellowCards: {
      type: Number,
      default: 0,
      min: 0,
    },

    awayYellowCards: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Red Cards
    homeRedCards: {
      type: Number,
      default: 0,
      min: 0,
    },

    awayRedCards: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Match Report
    matchReport: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: "",
    },

    // Result Submission
    resultSubmittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Result Approval
    resultApprovedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    resultApprovedAt: {
      type: Date,
      default: null,
    },

    // Administrator Notes
    adminNotes: {
      type: String,
      trim: true,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

// ============================================
// INDEXES
// ============================================

// Prevent duplicate match numbers in a tournament.
tournamentMatchSchema.index(
  {
    tournament: 1,
    matchNumber: 1,
  },
  {
    unique: true,
  }
);

// Efficiently retrieve tournament matches by round and date.
tournamentMatchSchema.index({
  tournament: 1,
  round: 1,
  scheduledAt: 1,
});

// Efficiently retrieve matches by tournament and status.
tournamentMatchSchema.index({
  tournament: 1,
  status: 1,
});

// ============================================
// EXPORT MODEL
// ============================================

module.exports = mongoose.model(
  "TournamentMatch",
  tournamentMatchSchema
);
