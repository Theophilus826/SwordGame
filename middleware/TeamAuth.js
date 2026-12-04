
const mongoose = require("mongoose");
const Team = require("../models/Team");
const TeamMembership = require("../models/TeamMembership");

const teamAuth = (...requirements) => {
  return async (req, res, next) => {
    try {
      const userId = req.user?._id;

      const teamId =
        req.params.teamId ||
        req.params.id ||
        req.body.team;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Please log in first",
        });
      }

      if (!mongoose.isValidObjectId(teamId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid team ID",
        });
      }

      const team = await Team.findById(teamId)
        .select("_id name registeredBy approvalStatus")
        .lean();

      if (!team) {
        return res.status(404).json({
          success: false,
          message: "Team not found",
        });
      }

      // Platform administrators have global access.
      if (req.user.isAdmin === true) {
        req.team = team;
        req.teamMembership = null;
        req.teamId = teamId;
        req.isPlatformAdmin = true;
        req.isTeamOwner = false;

        return next();
      }

      if (team.approvalStatus !== "approved") {
        return res.status(403).json({
          success: false,
          message: "This team registration is awaiting director approval",
        });
      }

      // Team creator/owner has full access.
     
      const isOwner =
        team.registeredBy?.toString() === userId.toString();


      if (isOwner) {
        req.team = team;
        req.teamMembership = null;
        req.teamId = teamId;
        req.isPlatformAdmin = false;
        req.isTeamOwner = true;

        return next();
      }

      // Only accepted and active memberships grant access.
      const membership = await TeamMembership.findOne({
        team: teamId,
        user: userId,
        status: "accepted",
        isActive: true,
      }).lean();

      if (!membership) {
        return res.status(403).json({
          success: false,
          message: "You are not authorized for this team",
        });
      }

      // Extract role requirements.
      const roles = requirements.filter(
        (item) => typeof item === "string"
      );

      // Extract permission requirements.
      const permissions = requirements
        .filter(
          (item) =>
            item &&
            typeof item === "object" &&
            typeof item.permission === "string"
        )
        .map((item) => item.permission);

      // Role checks.
      if (roles.length > 0 && !roles.includes(membership.role)) {
        return res.status(403).json({
          success: false,
          message: "Insufficient team role",
        });
      }

      // Permission checks.
      const memberPermissions = membership.permissions || [];

      const hasAllPermissions = permissions.every(
        (permission) =>
          memberPermissions.includes("*") ||
          memberPermissions.includes(permission)
      );

      if (!hasAllPermissions) {
        return res.status(403).json({
          success: false,
          message: "You do not have permission to perform this action",
          requiredPermissions: permissions,
        });
      }

      // Attach authorization information to request.
      req.team = team;
      req.teamMembership = membership;
      req.teamId = teamId;
      req.isPlatformAdmin = false;
      req.isTeamOwner = false;

      return next();

    } catch (error) {
      console.error("Team Auth Error:", error);

      return res.status(500).json({
        success: false,
        message: "Team authorization error",
      });
    }
  };
};

module.exports = teamAuth;
