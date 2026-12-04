
const mongoose = require("mongoose");

const {
  TEAM_STAFF_ROLES,
  TEAM_STAFF_PERMISSIONS,
} = require("./teamStaffPermissions");

const teamStaffSchema = new mongoose.Schema(
  {
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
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
      enum: TEAM_STAFF_ROLES,
      required: true,
    },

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
          enum: TEAM_STAFF_PERMISSIONS,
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

// One active team staff appointment per user per team.
teamStaffSchema.index(
  { team: 1, user: 1, isActive: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isActive: true,
    },
  }
);

// One pending invitation per user per team.
teamStaffSchema.index(
  { team: 1, user: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "pending",
    },
  }
);

// Team staff listing.
teamStaffSchema.index({
  team: 1,
  isActive: 1,
  role: 1,
});

// User's active team appointments.
teamStaffSchema.index({
  user: 1,
  isActive: 1,
});

// Appointment history.
teamStaffSchema.index({
  team: 1,
  createdAt: -1,
});

module.exports =
  mongoose.models.TeamStaff ||
  mongoose.model("TeamStaff", teamStaffSchema);

module.exports.TEAM_STAFF_ROLES = TEAM_STAFF_ROLES;
module.exports.TEAM_STAFF_PERMISSIONS = TEAM_STAFF_PERMISSIONS;
