
const mongoose = require("mongoose");

const Tournament = require("../models/Tournament");
const TournamentStaff = require("../models/TournamentStaff");
const ROLE_PERMISSIONS = require("../models/staffPermissions");

const {
  COMMITTEE_ROLES,
  STAFF_PERMISSIONS,
} = require("../models/staffPermissions");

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
  console.error(error);

  if (error.code === 11000) {
    return sendError(
      res,
      409,
      "This user or committee position is already occupied."
    );
  }

  return sendError(
    res,
    500,
    "An unexpected server error occurred."
  );
};

// --------------------------------------
// Tournament access authorization
// --------------------------------------

const getTournamentAccess = async (tournamentId, userId) => {
  const tournament = await Tournament.findById(tournamentId);

  if (!tournament) {
    return {
      error: "Tournament not found.",
      status: 404,
    };
  }

  if (tournament.organizer.toString() === userId.toString()) {
    return {
      tournament,
      isOrganizer: true,
      permissions: ["*"],
    };
  }

  const staff = await TournamentStaff.findOne({
    tournament: tournamentId,
    user: userId,
    status: "accepted",
    isActive: true,
  });

  if (!staff) {
    return {
      error: "You are not authorized to access this tournament.",
      status: 403,
    };
  }

  return {
    tournament,
    staff,
    isOrganizer: false,
    permissions: staff.permissions || [],
  };
};

const canManageStaff = (access) =>
  access.isOrganizer ||
  access.permissions.includes("staff.manage");

const canViewStaff = (access) =>
  access.isOrganizer ||
  access.permissions.includes("staff.view") ||
  access.permissions.includes("staff.manage");

// --------------------------------------
// 1. Appoint committee member
// --------------------------------------

exports.appointStaff = async (req, res) => {
  try {
    const { tournamentId } = req.params;
    const { userId, role, permissions } = req.body;

    if (
      !isValidObjectId(tournamentId) ||
      !isValidObjectId(userId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    if (!COMMITTEE_ROLES.includes(role)) {
      return sendError(res, 400, "Invalid committee role.");
    }

    const access = await getTournamentAccess(
      tournamentId,
      getUserId(req)
    );

    if (access.error) {
      return sendError(res, access.status, access.error);
    }

    if (!canManageStaff(access)) {
      return sendError(res, 403, "Permission denied.");
    }

    if (
      permissions !== undefined &&
      (
        !Array.isArray(permissions) ||
        !permissions.every((permission) =>
          STAFF_PERMISSIONS.includes(permission)
        )
      )
    ) {
      return sendError(res, 400, "Invalid permissions supplied.");
    }

    // Check existing active appointment for this user.
    const existingUser = await TournamentStaff.findOne({
      tournament: tournamentId,
      user: userId,
      isActive: true,
    });

    if (existingUser) {
      return sendError(
        res,
        409,
        "This user is already a committee member."
      );
    }

    // Check whether this committee position is occupied.
    const existingRole = await TournamentStaff.findOne({
      tournament: tournamentId,
      role,
      isActive: true,
    });

    if (existingRole) {
      return sendError(
        res,
        409,
        "This committee position is already occupied."
      );
    }

    // Prevent duplicate pending invitations.
    const existingPendingUser = await TournamentStaff.findOne({
      tournament: tournamentId,
      user: userId,
      status: "pending",
    });

    if (existingPendingUser) {
      return sendError(
        res,
        409,
        "This user already has a pending invitation."
      );
    }

    const existingPendingRole = await TournamentStaff.findOne({
      tournament: tournamentId,
      role,
      status: "pending",
    });

    if (existingPendingRole) {
      return sendError(
        res,
        409,
        "This committee position already has a pending invitation."
      );
    }

    // Create invitation without granting access.
    const staff = await TournamentStaff.create({
      tournament: tournamentId,
      user: userId,
      role,
      permissions:
        permissions ?? ROLE_PERMISSIONS[role] ?? [],
      assignedBy: getUserId(req),
      status: "pending",
      isActive: false,
    });

    await staff.populate("user", "name email");

    return res.status(201).json({
      success: true,
      message: "Staff invitation sent successfully.",
      data: staff,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 2. Get all committee members
// --------------------------------------

exports.getTournamentStaff = async (req, res) => {
  try {
    const { tournamentId } = req.params;

    if (!isValidObjectId(tournamentId)) {
      return sendError(res, 400, "Invalid tournament ID.");
    }

    const access = await getTournamentAccess(
      tournamentId,
      getUserId(req)
    );

    if (access.error) {
      return sendError(res, access.status, access.error);
    }

    if (!canViewStaff(access)) {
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
      tournament: tournamentId,
    };

    if (active === "true") filter.isActive = true;
    if (active === "false") filter.isActive = false;

    if (role) {
      if (!COMMITTEE_ROLES.includes(role)) {
        return sendError(res, 400, "Invalid committee role.");
      }

      filter.role = role;
    }

    if (status) {
      if (!["pending", "accepted", "declined"].includes(status)) {
        return sendError(res, 400, "Invalid appointment status.");
      }

      filter.status = status;
    }

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(
      100,
      Math.max(1, Number(limit) || 20)
    );

    const [staff, total] = await Promise.all([
      TournamentStaff.find(filter)
        .populate("user", "name email avatar")
        .populate("assignedBy", "name email")
        .populate("updatedBy", "name email")
        .populate("deactivatedBy", "name email")
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),

      TournamentStaff.countDocuments(filter),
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
// 3. Get single committee member
// --------------------------------------

exports.getStaffById = async (req, res) => {
  try {
    const { tournamentId, staffId } = req.params;

    if (
      !isValidObjectId(tournamentId) ||
      !isValidObjectId(staffId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    const access = await getTournamentAccess(
      tournamentId,
      getUserId(req)
    );

    if (access.error) {
      return sendError(res, access.status, access.error);
    }

    if (!canViewStaff(access)) {
      return sendError(res, 403, "Permission denied.");
    }

    const staff = await TournamentStaff.findOne({
      _id: staffId,
      tournament: tournamentId,
    })
      .populate("user", "name email avatar")
      .populate("assignedBy", "name email")
      .populate("updatedBy", "name email")
      .populate("deactivatedBy", "name email");

    if (!staff) {
      return sendError(res, 404, "Committee member not found.");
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
// 4. Update role and permissions
// --------------------------------------

exports.updateStaff = async (req, res) => {
  try {
    const { tournamentId, staffId } = req.params;
    const { role, permissions } = req.body;

    if (
      !isValidObjectId(tournamentId) ||
      !isValidObjectId(staffId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    const access = await getTournamentAccess(
      tournamentId,
      getUserId(req)
    );

    if (access.error) {
      return sendError(res, access.status, access.error);
    }

    if (!canManageStaff(access)) {
      return sendError(res, 403, "Permission denied.");
    }

    const staff = await TournamentStaff.findOne({
      _id: staffId,
      tournament: tournamentId,
      status: "accepted",
      isActive: true,
    });

    if (!staff) {
      return sendError(res, 404, "Active committee member not found.");
    }

    if (role !== undefined) {
      if (!COMMITTEE_ROLES.includes(role)) {
        return sendError(res, 400, "Invalid committee role.");
      }

      // Check if another active staff member holds the new role.
      if (role !== staff.role) {
        const occupied = await TournamentStaff.findOne({
          tournament: tournamentId,
          role,
          isActive: true,
          _id: { $ne: staffId },
        });

        if (occupied) {
          return sendError(
            res,
            409,
            "This committee position is already occupied."
          );
        }
      }

      staff.role = role;

      if (permissions === undefined) {
        staff.permissions = ROLE_PERMISSIONS[role] ?? [];
      }
    }

    if (permissions !== undefined) {
      if (
        !Array.isArray(permissions) ||
        !permissions.every((permission) =>
          STAFF_PERMISSIONS.includes(permission)
        )
      ) {
        return sendError(res, 400, "Invalid permissions supplied.");
      }

      staff.permissions = [...new Set(permissions)];
    }

    staff.updatedBy = getUserId(req);

    await staff.save();
    await staff.populate("user", "name email");

    return res.status(200).json({
      success: true,
      message: "Committee member updated successfully.",
      data: staff,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 5. Deactivate committee member
// --------------------------------------

exports.deactivateStaff = async (req, res) => {
  try {
    const { tournamentId, staffId } = req.params;

    if (
      !isValidObjectId(tournamentId) ||
      !isValidObjectId(staffId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    const access = await getTournamentAccess(
      tournamentId,
      getUserId(req)
    );

    if (access.error) {
      return sendError(res, access.status, access.error);
    }

    if (!canManageStaff(access)) {
      return sendError(res, 403, "Permission denied.");
    }

    const staff = await TournamentStaff.findOne({
      _id: staffId,
      tournament: tournamentId,
      status: "accepted",
      isActive: true,
    });

    if (!staff) {
      return sendError(res, 404, "Active committee member not found.");
    }

    if (
      access.isOrganizer &&
      staff.user.toString() === getUserId(req).toString()
    ) {
      return sendError(
        res,
        400,
        "The tournament organizer cannot be deactivated as committee staff."
      );
    }

    staff.isActive = false;
    staff.deactivatedAt = new Date();
    staff.deactivatedBy = getUserId(req);

    await staff.save();

    return res.status(200).json({
      success: true,
      message: "Committee member deactivated successfully.",
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 6. Reactivate committee member
// --------------------------------------

exports.reactivateStaff = async (req, res) => {
  try {
    const { tournamentId, staffId } = req.params;

    if (
      !isValidObjectId(tournamentId) ||
      !isValidObjectId(staffId)
    ) {
      return sendError(res, 400, "Invalid ID provided.");
    }

    const access = await getTournamentAccess(
      tournamentId,
      getUserId(req)
    );

    if (access.error) {
      return sendError(res, access.status, access.error);
    }

    if (!canManageStaff(access)) {
      return sendError(res, 403, "Permission denied.");
    }

    // Only previously accepted appointments can be reactivated.
    const staff = await TournamentStaff.findOne({
      _id: staffId,
      tournament: tournamentId,
      status: "accepted",
      isActive: false,
    });

    if (!staff) {
      return sendError(
        res,
        404,
        "Inactive accepted committee member not found."
      );
    }

    const occupied = await TournamentStaff.findOne({
      tournament: tournamentId,
      isActive: true,
      $or: [
        { user: staff.user },
        { role: staff.role },
      ],
    });

    if (occupied) {
      return sendError(
        res,
        409,
        "The user or committee position is already occupied."
      );
    }

    staff.isActive = true;
    staff.deactivatedAt = null;
    staff.deactivatedBy = null;
    staff.updatedBy = getUserId(req);

    await staff.save();

    return res.status(200).json({
      success: true,
      message: "Committee member reactivated successfully.",
      data: staff,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 7. Committee appointment history
// --------------------------------------

exports.getStaffHistory = async (req, res) => {
  try {
    const { tournamentId } = req.params;

    if (!isValidObjectId(tournamentId)) {
      return sendError(res, 400, "Invalid tournament ID.");
    }

    const access = await getTournamentAccess(
      tournamentId,
      getUserId(req)
    );

    if (access.error) {
      return sendError(res, access.status, access.error);
    }

    if (!canManageStaff(access)) {
      return sendError(res, 403, "Permission denied.");
    }

    const history = await TournamentStaff.find({
      tournament: tournamentId,
    })
      .populate("user", "name email")
      .populate("assignedBy", "name email")
      .populate("updatedBy", "name email")
      .populate("deactivatedBy", "name email")
      .sort({ createdAt: -1 });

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
    const appointments = await TournamentStaff.find({
      user: getUserId(req),
      status: "pending",
      isActive: false,
    })
      .populate("tournament", "name")
      .populate("assignedBy", "name email")
      .sort({ createdAt: -1 });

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
      return sendError(res, 400, "Invalid staff appointment ID.");
    }

    if (!["accepted", "declined"].includes(decision)) {
      return sendError(
        res,
        400,
        "Decision must be accepted or declined."
      );
    }

    // A user can only respond to their own invitation.
    const appointment = await TournamentStaff.findOne({
      _id: staffId,
      user: getUserId(req),
      status: "pending",
      isActive: false,
    });

    if (!appointment) {
      return sendError(
        res,
        404,
        "Pending staff invitation not found."
      );
    }

    if (decision === "accepted") {
      // Check if the user already has an active assignment.
      const existingUser = await TournamentStaff.findOne({
        tournament: appointment.tournament,
        user: getUserId(req),
        isActive: true,
      });

      if (existingUser) {
        return sendError(
          res,
          409,
          "You already have an active staff appointment in this tournament."
        );
      }

      // Check whether the position has already been filled.
      const existingRole = await TournamentStaff.findOne({
        tournament: appointment.tournament,
        role: appointment.role,
        isActive: true,
      });

      if (existingRole) {
        return sendError(
          res,
          409,
          "This committee position has already been filled."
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
          ? "You have accepted the staff invitation."
          : "You have declined the staff invitation.",
      data: appointment,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

// --------------------------------------
// 10. Get my active Tournament Director appointments
// --------------------------------------

exports.getMyDirectorAppointments = async (req, res) => {
  try {
    const appointments = await TournamentStaff.find({
      user: getUserId(req),
      role: "tournament_director",
      status: "accepted",
      isActive: true,
    })
      .populate("tournament", "name")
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
