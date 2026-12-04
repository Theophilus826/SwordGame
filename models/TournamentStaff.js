
const mongoose = require("mongoose");

const {
  COMMITTEE_ROLES,
  STAFF_PERMISSIONS,
} = require("./staffPermissions");

const tournamentStaffSchema = new mongoose.Schema(
  {
    tournament: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tournament",
      required: true,
      index: true,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    role: {
      type: String,
      enum: COMMITTEE_ROLES,
      required: true,
    },

    // Appointment approval status
    status: {
      type: String,
      enum: ["pending", "accepted", "declined"],
      default: "pending",
      index: true,
    },

    acceptedAt: {
      type: Date,
      default: null,
    },

    declinedAt: {
      type: Date,
      default: null,
    },

    permissions: {
      type: [
        {
          type: String,
          enum: STAFF_PERMISSIONS,
        },
      ],
      default: [],
    },

    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    assignedAt: {
      type: Date,
      default: Date.now,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    deactivatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    deactivatedAt: {
      type: Date,
      default: null,
    },

    // Only accepted appointments can be active.
    isActive: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// One active committee position per user per tournament.
// The filtered field in each key keeps the partial indexes distinct.
tournamentStaffSchema.index(
  { tournament: 1, user: 1, isActive: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isActive: true,
    },
  }
);

// One active holder per committee position.
tournamentStaffSchema.index(
  { tournament: 1, role: 1, isActive: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isActive: true,
    },
  }
);

// One pending appointment per user per tournament.
tournamentStaffSchema.index(
  { tournament: 1, user: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "pending",
    },
  }
);

// One pending appointment per committee position.
tournamentStaffSchema.index(
  { tournament: 1, role: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "pending",
    },
  }
);

tournamentStaffSchema.index({
  tournament: 1,
  isActive: 1,
  role: 1,
});

tournamentStaffSchema.index({
  user: 1,
  isActive: 1,
});

module.exports =
  mongoose.models.TournamentStaff ||
  mongoose.model("TournamentStaff", tournamentStaffSchema);

module.exports.COMMITTEE_ROLES = COMMITTEE_ROLES;
module.exports.STAFF_PERMISSIONS = STAFF_PERMISSIONS;
