
const express = require("express");

const router = express.Router();

const staffController = require("../controller/TournamentStaffController");

const { protect } = require("../middleware/AuthMiddleware");

// --------------------------------------
// STAFF INVITATIONS
// --------------------------------------

// Get invitations belonging to the logged-in user.
router.get(
  "/staff/my-appointments",
  protect,
  staffController.getMyAppointments
);

// Accept or decline an invitation.
router.patch(
  "/staff/:staffId/respond",
  protect,
  staffController.respondToAppointment
);

// --------------------------------------
// TOURNAMENT STAFF MANAGEMENT
// --------------------------------------

// Appoint a committee member.
router.post(
  "/:tournamentId/staff",
  protect,
  staffController.appointStaff
);

// Get all committee members.
router.get(
  "/:tournamentId/staff",
  protect,
  staffController.getTournamentStaff
);

// Get committee appointment history.
router.get(
  "/:tournamentId/staff/history",
  protect,
  staffController.getStaffHistory
);

// Get one committee member.
router.get(
  "/:tournamentId/staff/:staffId",
  protect,
  staffController.getStaffById
);

// Update role and permissions.
router.patch(
  "/:tournamentId/staff/:staffId",
  protect,
  staffController.updateStaff
);

// Deactivate committee member.
router.patch(
  "/:tournamentId/staff/:staffId/deactivate",
  protect,
  staffController.deactivateStaff
);

// Reactivate committee member.
router.patch(
  "/:tournamentId/staff/:staffId/reactivate",
  protect,
  staffController.reactivateStaff
);

// Get active Tournament Director appointments.
router.get(
  "/staff/my-director-appointments",
  protect,
  staffController.getMyDirectorAppointments
);

module.exports = router;
