
const mongoose = require("mongoose");

const TeamStaff = require("../models/TeamStaff");

const {
  TEAM_STAFF_ROLES,
  TEAM_STAFF_PERMISSIONS,
  ROLE_PERMISSIONS,
} = require("../models/teamStaffPermissions");

// --------------------------------------
// Helpers
// --------------------------------------

const getUserId = (req) => req.user?._id;

const isValidObjectId = (id) =>
  mongoose.Types.ObjectId.isValid(id);

const sendError = (res, statusCode, message) =>
  res.status(statusCode).json({
    success: false,
    message,
  });

const handleError = (res, error) => {
  console.error("Team Staff Controller Error:", error);

  if (error.code === 11000) {
    return sendError(
      res,
      409,
      "This user already has a pending or active staff appointment in this team."
    );
  }

  if (error.name === "ValidationError") {
    return sendError(res, 400, error.message);
  }

  return sendError(
    res,
    500,
    "An unexpected server error occurred."
  );
};

// --------------------------------------
// Team authorization helpers
// --------------------------------------

const canManageStaff = (req) => {
  if (req.isPlatformAdmin || req.isTeamOwner) {
    return true;
  }

  const permissions = req.teamMembership?.permissions || [];

  return (
    permissions.includes("*") ||
    permissions.includes("staff.manage")
  );
};

const canViewStaff = (req) => {
  if (canManageStaff(req)) {
    return true;
  }

  const permissions = req.teamMembership?.permissions || [];

  return permissions.includes("staff.view");
};

const getTeamId = (req) =>
  req.teamId || req.params.teamId;

const hasValidPermissions = (permissions) =>
  Array.isArray(permissions) &&
  permissions.every((permission) =>
    TEAM_STAFF_PERMISSIONS.includes(permission)
  );

// --------------------------------------
// Populate helper
// --------------------------------------

const populateStaff = (query) =>
  query
    .populate("user", "name email avatar")
    .populate("assignedBy", "name email")
    .populate("updatedBy", "name email")
    .populate("deactivatedBy", "name email");

// --------------------------------------
// 1. Appoint team staff
// --------------------------------------

exports.appointStaff = async (req, res) => {
  try {
    const teamId = getTeamId(req);
    const assignedBy = getUserId(req);

    const { userId, role, permissions } = req.body;

    if (
      !isValidObjectId(teamId) ||
      !isValidObjectId(userId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    if (!canManageStaff(req)) {
      return sendError(res, 403, "Permission denied.");
    }

    if (!TEAM_STAFF_ROLES.includes(role)) {
      return sendError(res, 400, "Invalid team staff role.");
    }

    if (
      permissions !== undefined &&
      !hasValidPermissions(permissions)
    ) {
      return sendError(
        res,
        400,
        "Invalid staff permissions supplied."
      );
    }

    // Prevent appointing yourself as technical staff
    // when you already have an active appointment.
    const existingActive = await TeamStaff.findOne({
      team: teamId,
      user: userId,
      isActive: true,
    });

    if (existingActive) {
      return sendError(
        res,
        409,
        "This user already has an active staff appointment."
      );
    }

    // Prevent duplicate pending invitations.
    const existingPending = await TeamStaff.findOne({
      team: teamId,
      user: userId,
      status: "pending",
    });

    if (existingPending) {
      return sendError(
        res,
        409,
        "This user already has a pending staff invitation."
      );
    }

    const staff = await TeamStaff.create({
      team: teamId,
      user: userId,
      role,
      permissions:
        permissions !== undefined
          ? [...new Set(permissions)]
          : ROLE_PERMISSIONS[role] || [],
      assignedBy,
      status: "pending",
      isActive: false,
    });

    await populateStaff(
      TeamStaff.findById(staff._id)
    );

    return res.status(201).json({
      success: true,
      message: "Team staff invitation sent successfully.",
      data: staff,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 2. Get all team staff
// --------------------------------------

exports.getTeamStaff = async (req, res) => {
  try {
    const teamId = getTeamId(req);

    if (!isValidObjectId(teamId)) {
      return sendError(res, 400, "Invalid team ID.");
    }

    if (!canViewStaff(req)) {
      return sendError(res, 403, "Permission denied.");
    }

    const {
      active,
      role,
      status,
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {
      team: teamId,
    };

    if (active === "true") {
      filter.isActive = true;
    }

    if (active === "false") {
      filter.isActive = false;
    }

    if (role) {
      if (!TEAM_STAFF_ROLES.includes(role)) {
        return sendError(res, 400, "Invalid staff role.");
      }

      filter.role = role;
    }

    if (status) {
      if (
        !["pending", "accepted", "declined"].includes(status)
      ) {
        return sendError(
          res,
          400,
          "Invalid appointment status."
        );
      }

      filter.status = status;
    }

    const safePage = Math.max(1, Number(page) || 1);

    const safeLimit = Math.min(
      100,
      Math.max(1, Number(limit) || 20)
    );

    const [staff, total] = await Promise.all([
      populateStaff(TeamStaff.find(filter))
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),

      TeamStaff.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: staff,
      pagination: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 3. Get single team staff appointment
// --------------------------------------

exports.getStaffById = async (req, res) => {
  try {
    const teamId = getTeamId(req);
    const { staffId } = req.params;

    if (
      !isValidObjectId(teamId) ||
      !isValidObjectId(staffId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    if (!canViewStaff(req)) {
      return sendError(res, 403, "Permission denied.");
    }

    const staff = await populateStaff(
      TeamStaff.findOne({
        _id: staffId,
        team: teamId,
      })
    );

    if (!staff) {
      return sendError(
        res,
        404,
        "Team staff appointment not found."
      );
    }

    return res.status(200).json({
      success: true,
      data: staff,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 4. Update staff role and permissions
// --------------------------------------

exports.updateStaff = async (req, res) => {
  try {
    const teamId = getTeamId(req);
    const { staffId } = req.params;
    const { role, permissions } = req.body;

    if (
      !isValidObjectId(teamId) ||
      !isValidObjectId(staffId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    if (!canManageStaff(req)) {
      return sendError(res, 403, "Permission denied.");
    }

    if (
      role === undefined &&
      permissions === undefined
    ) {
      return sendError(
        res,
        400,
        "Provide a role or permissions to update."
      );
    }

    const staff = await TeamStaff.findOne({
      _id: staffId,
      team: teamId,
      status: "accepted",
      isActive: true,
    });

    if (!staff) {
      return sendError(
        res,
        404,
        "Active team staff member not found."
      );
    }

    if (role !== undefined) {
      if (!TEAM_STAFF_ROLES.includes(role)) {
        return sendError(res, 400, "Invalid staff role.");
      }

      staff.role = role;

      // Apply the new role's defaults unless
      // custom permissions are explicitly supplied.
      if (permissions === undefined) {
        staff.permissions = ROLE_PERMISSIONS[role] || [];
      }
    }

    if (permissions !== undefined) {
      if (!hasValidPermissions(permissions)) {
        return sendError(
          res,
          400,
          "Invalid staff permissions supplied."
        );
      }

      staff.permissions = [...new Set(permissions)];
    }

    staff.updatedBy = getUserId(req);

    await staff.save();
    await populateStaff(
      TeamStaff.findById(staff._id)
    );

    return res.status(200).json({
      success: true,
      message: "Team staff updated successfully.",
      data: staff,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 5. Deactivate team staff
// --------------------------------------

exports.deactivateStaff = async (req, res) => {
  try {
    const teamId = getTeamId(req);
    const { staffId } = req.params;

    if (
      !isValidObjectId(teamId) ||
      !isValidObjectId(staffId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    if (!canManageStaff(req)) {
      return sendError(res, 403, "Permission denied.");
    }

    const staff = await TeamStaff.findOne({
      _id: staffId,
      team: teamId,
      status: "accepted",
      isActive: true,
    });

    if (!staff) {
      return sendError(
        res,
        404,
        "Active team staff member not found."
      );
    }

    staff.isActive = false;
    staff.deactivatedAt = new Date();
    staff.deactivatedBy = getUserId(req);
    staff.updatedBy = getUserId(req);

    await staff.save();

    return res.status(200).json({
      success: true,
      message: "Team staff deactivated successfully.",
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 6. Reactivate team staff
// --------------------------------------

exports.reactivateStaff = async (req, res) => {
  try {
    const teamId = getTeamId(req);
    const { staffId } = req.params;

    if (
      !isValidObjectId(teamId) ||
      !isValidObjectId(staffId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    if (!canManageStaff(req)) {
      return sendError(res, 403, "Permission denied.");
    }

    const staff = await TeamStaff.findOne({
      _id: staffId,
      team: teamId,
      status: "accepted",
      isActive: false,
    });

    if (!staff) {
      return sendError(
        res,
        404,
        "Inactive accepted team staff member not found."
      );
    }

    // Check whether this user already has another
    // active staff appointment in this team.
    const occupied = await TeamStaff.findOne({
      team: teamId,
      user: staff.user,
      isActive: true,
      _id: { $ne: staffId },
    });

    if (occupied) {
      return sendError(
        res,
        409,
        "This user already has an active staff appointment."
      );
    }

    staff.isActive = true;
    staff.deactivatedAt = null;
    staff.deactivatedBy = null;
    staff.updatedBy = getUserId(req);

    await staff.save();

    return res.status(200).json({
      success: true,
      message: "Team staff reactivated successfully.",
      data: staff,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 7. Get team staff appointment history
// --------------------------------------

exports.getStaffHistory = async (req, res) => {
  try {
    const teamId = getTeamId(req);

    if (!isValidObjectId(teamId)) {
      return sendError(res, 400, "Invalid team ID.");
    }

    if (!canManageStaff(req)) {
      return sendError(res, 403, "Permission denied.");
    }

    const history = await populateStaff(
      TeamStaff.find({
        team: teamId,
      })
    )
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: history,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 8. Get my pending staff invitations
// --------------------------------------

exports.getMyAppointments = async (req, res) => {
  try {
    const appointments = await TeamStaff.find({
      user: getUserId(req),
      status: "pending",
      isActive: false,
    })
      .populate("team", "name logo")
      .populate("assignedBy", "name email")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: appointments,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 9. Accept or decline staff invitation
// --------------------------------------

exports.respondToAppointment = async (req, res) => {
  try {
    const { staffId } = req.params;
    const { decision } = req.body;

    if (!isValidObjectId(staffId)) {
      return sendError(
        res,
        400,
        "Invalid staff appointment ID."
      );
    }

    if (!["accepted", "declined"].includes(decision)) {
      return sendError(
        res,
        400,
        "Decision must be accepted or declined."
      );
    }

    // Only the invited user can respond.
    const appointment = await TeamStaff.findOne({
      _id: staffId,
      user: getUserId(req),
      status: "pending",
      isActive: false,
    });

    if (!appointment) {
      return sendError(
        res,
        404,
        "Pending team staff invitation not found."
      );
    }

    if (decision === "accepted") {
      // A user can only have one active staff appointment
      // in the same team.
      const existingActive = await TeamStaff.findOne({
        team: appointment.team,
        user: getUserId(req),
        isActive: true,
      });

      if (existingActive) {
        return sendError(
          res,
          409,
          "You already have an active staff appointment in this team."
        );
      }

      appointment.status = "accepted";
      appointment.isActive = true;
      appointment.acceptedAt = new Date();
      appointment.declinedAt = null;
    } else {
      appointment.status = "declined";
      appointment.isActive = false;
      appointment.declinedAt = new Date();
    }

    await appointment.save();

    return res.status(200).json({
      success: true,
      message:
        decision === "accepted"
          ? "You have accepted the team staff invitation."
          : "You have declined the team staff invitation.",
      data: appointment,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 10. Get my active team staff appointments
// --------------------------------------

exports.getMyTeamStaffAppointments = async (req, res) => {
  try {
    const appointments = await TeamStaff.find({
      user: getUserId(req),
      status: "accepted",
      isActive: true,
    })
      .populate("team", "name logo")
      .populate("assignedBy", "name email")
      .sort({ acceptedAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: appointments,
    });
  } catch (error) {
    return handleError(res, error);
  }
};
