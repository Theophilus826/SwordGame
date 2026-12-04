
const express = require("express");
const router = express.Router();

const TeamStaffController = require("../controller/TeamStaffController");

const { protect } = require("../middleware/AuthMiddleware");
const teamAuth = require("../middleware/TeamAuth");

// ======================================
// 1. Personal staff appointments
// ======================================

// Get my pending staff invitations
router.get(
  "/staff/my-appointments",
  protect,
  TeamStaffController.getMyAppointments
);

// Get my active staff appointments
router.get(
  "/staff/my-active-appointments",
  protect,
  TeamStaffController.getMyTeamStaffAppointments
);

// Accept or decline staff invitation
router.patch(
  "/staff/my-appointments/:staffId/respond",
  protect,
  TeamStaffController.respondToAppointment
);

// ======================================
// 2. Team staff management
// ======================================

// Appoint staff
router.post(
  "/:teamId/staff",
  protect,
  teamAuth({ permission: "staff.manage" }),
  TeamStaffController.appointStaff
);

// Get all team staff
router.get(
  "/:teamId/staff",
  protect,
  teamAuth({ permission: "staff.view" }),
  TeamStaffController.getTeamStaff
);

// Get staff appointment history
router.get(
  "/:teamId/staff/history",
  protect,
  teamAuth({ permission: "staff.manage" }),
  TeamStaffController.getStaffHistory
);

// Get individual staff appointment
router.get(
  "/:teamId/staff/:staffId",
  protect,
  teamAuth({ permission: "staff.view" }),
  TeamStaffController.getStaffById
);

// Update staff role and permissions
router.put(
  "/:teamId/staff/:staffId",
  protect,
  teamAuth({ permission: "staff.manage" }),
  TeamStaffController.updateStaff
);

// Deactivate staff
router.patch(
  "/:teamId/staff/:staffId/deactivate",
  protect,
  teamAuth({ permission: "staff.manage" }),
  TeamStaffController.deactivateStaff
);

// Reactivate staff
router.patch(
  "/:teamId/staff/:staffId/reactivate",
  protect,
  teamAuth({ permission: "staff.manage" }),
  TeamStaffController.reactivateStaff
);

module.exports = router;
