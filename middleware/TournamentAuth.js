
const mongoose = require("mongoose");
const Tournament = require("../models/Tournament");
const TournamentStaff = require("../models/TournamentStaff");

const tournamentAuth = (...requirements) => {
  return async (req, res, next) => {
    try {
      const userId = req.user?._id;

      const tournamentId =
        req.params.tournamentId ||
        req.params.id ||
        req.body.tournament;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Please log in first",
        });
      }

      if (!mongoose.isValidObjectId(tournamentId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid tournament ID",
        });
      }

      const tournament = await Tournament.findById(tournamentId)
        .select("_id organizer createdBy")
        .lean();

      if (!tournament) {
        return res.status(404).json({
          success: false,
          message: "Tournament not found",
        });
      }

      // Platform administrators have global access.
      if (req.user.isAdmin === true) {
        req.tournament = tournament;
        req.tournamentStaff = null;
        req.tournamentId = tournamentId;
        req.isPlatformAdmin = true;
        req.isTournamentOrganizer = false;
        return next();
      }

      // The tournament organizer has full access to their tournament.
      const isOrganizer =
        tournament.organizer?.toString() === userId.toString();

      if (isOrganizer) {
        req.tournament = tournament;
        req.tournamentStaff = null;
        req.tournamentId = tournamentId;
        req.isPlatformAdmin = false;
        req.isTournamentOrganizer = true;
        return next();
      }

      // Only accepted, active appointments grant staff access.
      const staff = await TournamentStaff.findOne({
        tournament: tournamentId,
        user: userId,
        status: "accepted",
        isActive: true,
      }).lean();

      if (!staff) {
        return res.status(403).json({
          success: false,
          message: "You are not authorized for this tournament",
        });
      }

      const roles = requirements.filter(
        (item) => typeof item === "string"
      );

      const permissions = requirements
        .filter(
          (item) =>
            item &&
            typeof item === "object" &&
            typeof item.permission === "string"
        )
        .map((item) => item.permission);

      // Backward-compatible role checks.
      if (roles.length > 0 && !roles.includes(staff.role)) {
        return res.status(403).json({
          success: false,
          message: "Insufficient tournament role",
        });
      }

      // Permission checks.
      const staffPermissions = staff.permissions || [];
      const hasAllPermissions = permissions.every(
        (permission) =>
          staffPermissions.includes("*") ||
          staffPermissions.includes(permission)
      );

      if (!hasAllPermissions) {
        return res.status(403).json({
          success: false,
          message: "You do not have permission to perform this action",
          requiredPermissions: permissions,
        });
      }

      req.tournament = tournament;
      req.tournamentStaff = staff;
      req.tournamentId = tournamentId;
      req.isPlatformAdmin = false;
      req.isTournamentOrganizer = false;

      return next();
    } catch (error) {
      console.error("Tournament Auth Error:", error);

      return res.status(500).json({
        success: false,
        message: "Authorization error",
      });
    }
  };
};

module.exports = tournamentAuth;
