
const express = require("express");
const router = express.Router();

const { protect, admin } = require("../middleware/AuthMiddleware");
const tournamentAuth = require("../middleware/TournamentAuth");

const {
  createTournament,
  importTournaments,
  getPublicTournaments,
  getTournamentById,
  getManagedTournamentById,
  getMyTournaments,
  getAdminDashboard,
  updateTournament,
  publishTournament,
  changeTournamentStatus,
  deleteTournament,
} = require("../controller/TournamentController");
const { getTournamentPayments } = require("../controller/TournamentPaymentController");

// ======================================
// ADMIN DASHBOARD
// ======================================
router.get(
  "/dashboard",
  protect,
  admin,
  getAdminDashboard
);

// ======================================
// PUBLIC ROUTES
// ======================================
router.get("/", getPublicTournaments);

// ======================================
// AUTHENTICATED ROUTES
// ======================================
router.post("/", protect, createTournament);
router.post("/import", protect, admin, importTournaments);

router.get(
  "/my/managed",
  protect,
  getMyTournaments
);

// ======================================
// TOURNAMENT STAFF ROUTES
// ======================================
router.patch(
  "/:tournamentId/settings",
  protect,
  tournamentAuth("super_admin", "tournament_admin"),
  updateTournament
);

router.patch(
  "/:tournamentId/publish",
  protect,
  tournamentAuth("super_admin", "tournament_director"),
  publishTournament
);

router.patch(
  "/:tournamentId/status",
  protect,
  tournamentAuth("super_admin", "tournament_admin", "tournament_director"),
  changeTournamentStatus
);

router.get(
  "/:tournamentId/payments",
  protect,
  tournamentAuth(
    "super_admin",
    "tournament_admin",
    "tournament_director",
    "finance_manager"
  ),
  getTournamentPayments
);

router.delete(
  "/:tournamentId",
  protect,
  tournamentAuth("super_admin"),
  deleteTournament
);

router.get(
  "/:tournamentId/managed",
  protect,
  tournamentAuth(),
  getManagedTournamentById
);

// ======================================
// GET SINGLE TOURNAMENT
// KEEP THIS LAST
// ======================================
router.get("/:id", getTournamentById);

module.exports = router;
