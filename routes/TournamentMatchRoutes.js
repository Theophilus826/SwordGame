
const express = require("express");
const router = express.Router();

const {
  createMatch,
  getTournamentMatches,
  getTournamentMatchById,
  updateMatch,
  startMatch,
  submitMatchResult,
  approveMatchResult,
  assignReferee,
  postponeMatch,
  cancelMatch,
  deleteMatch,
} = require("../controller/TournamentMatchController");

const { protect } = require("../middleware/AuthMiddleware");
const tournamentAuth = require("../middleware/TournamentAuth");

// All routes require authentication
router.use(protect);

// Get all tournament matches
router.get(
  "/:tournamentId/matches",
  getTournamentMatches
);

// Get a specific match
router.get(
  "/:tournamentId/matches/:matchId",
  getTournamentMatchById
);

// Create a match
router.post(
  "/:tournamentId/matches",
  tournamentAuth("super_admin", "admin"),
  createMatch
);

// Update match
router.patch(
  "/:tournamentId/matches/:matchId",
  tournamentAuth("super_admin", "admin", "organizer"),
  updateMatch
);

// Start match
router.patch(
  "/:tournamentId/matches/:matchId/start",
  tournamentAuth("super_admin", "admin", "referee"),
  startMatch
);

// Submit result
router.patch(
  "/:tournamentId/matches/:matchId/result",
  tournamentAuth("super_admin", "admin", "referee"),
  submitMatchResult
);

// Approve result
router.patch(
  "/:tournamentId/matches/:matchId/approve-result",
  tournamentAuth("super_admin", "admin"),
  approveMatchResult
);

// Assign referee
router.patch(
  "/:tournamentId/matches/:matchId/assign-referee",
  tournamentAuth("super_admin", "admin", "organizer"),
  assignReferee
);

// Postpone match
router.patch(
  "/:tournamentId/matches/:matchId/postpone",
  tournamentAuth("super_admin", "admin", "organizer"),
  postponeMatch
);

// Cancel match
router.patch(
  "/:tournamentId/matches/:matchId/cancel",
  tournamentAuth("super_admin", "admin"),
  cancelMatch
);

// Delete match
router.delete(
  "/:tournamentId/matches/:matchId",
  tournamentAuth("super_admin", "admin"),
  deleteMatch
);

module.exports = router;
