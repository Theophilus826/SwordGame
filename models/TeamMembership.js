
const mongoose = require("mongoose");

const {
  TEAM_ROLES,
  TEAM_PERMISSIONS,
  ROLE_PERMISSIONS,
} = require("./teamPermissions");

const teamMembershipSchema = new mongoose.Schema(
  {
    // Team the user belongs to
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },

    // User receiving the appointment
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // Team position
    role: {
      type: String,
      enum: TEAM_ROLES,
      required: true,
    },

    // Appointment approval status
    status: {
      type: String,
      enum: ["pending", "accepted", "declined"],
      default: "pending",
      index: true,
    },

    // Permissions assigned to this membership
    permissions: {
      type: [
        {
          type: String,
          enum: ["*", ...TEAM_PERMISSIONS],
        },
      ],
      default: [],
    },

    // Appointment acceptance
    acceptedAt: {
      type: Date,
      default: null,
    },

    declinedAt: {
      type: Date,
      default: null,
    },

    // Appointment assignment
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    assignedAt: {
      type: Date,
      default: Date.now,
    },

    // Last user to update the appointment
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Membership deactivation
    deactivatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    deactivatedAt: {
      type: Date,
      default: null,
    },

    // Only accepted appointments can be active
    isActive: {
      type: Boolean,
      default: false,
      index: true,
    },

    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

// Automatically assign permissions based on the selected role
teamMembershipSchema.pre("validate", function () {
  if (this.isNew || this.isModified("role")) {
    this.permissions = ROLE_PERMISSIONS[this.role] || [];
  }

  if (this.isActive && this.status !== "accepted") {
    throw new Error("Only accepted team appointments can be active.");
  }

  if (this.isActive && this.deactivatedAt) {
    throw new Error("A deactivated membership cannot be active.");
  }
});

// One active membership per user per team
teamMembershipSchema.index(
  { team: 1, user: 1, isActive: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isActive: true,
    },
  }
);

// Only ONE active manager per team
teamMembershipSchema.index(
  { team: 1, role: 1, isActive: 1 },
  {
    unique: true,
    partialFilterExpression: {
      role: "manager",
      isActive: true,
    },
  }
);

// One pending appointment per user per team
teamMembershipSchema.index(
  { team: 1, user: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "pending",
    },
  }
);

// Only one pending manager appointment per team
teamMembershipSchema.index(
  { team: 1, role: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: {
      role: "manager",
      status: "pending",
    },
  }
);

// Team membership lookup
teamMembershipSchema.index({
  team: 1,
  isActive: 1,
  role: 1,
});

// User membership lookup
teamMembershipSchema.index({
  user: 1,
  isActive: 1,
});

module.exports =
  mongoose.models.TeamMembership ||
  mongoose.model("TeamMembership", teamMembershipSchema);

module.exports.TEAM_ROLES = TEAM_ROLES;
module.exports.TEAM_PERMISSIONS = TEAM_PERMISSIONS;
