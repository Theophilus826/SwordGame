
const express = require("express");
const router = express.Router();

const {
  searchRegisteredUsers,
  registerPlayer,
  getTeamPlayers,
  getPlayerById,
  updatePlayer,
  updatePlayerStatus,
  deletePlayer,
} = require("../controller/PlayerController");

const { protect } = require("../middleware/AuthMiddleware");
const teamAuth = require("../middleware/TeamAuth");

router.use(protect);

// ========================================
// SEARCH EXISTING REGISTERED USERS
// GET /api/:teamId/players/search-users?search=john
// ========================================
router.get(
  "/:teamId/players/search-users",
  teamAuth({ permission: "players.register" }),
  searchRegisteredUsers
);

// ========================================
// REGISTER PLAYER
// POST /api/:teamId/players
// ========================================
router.post(
  "/:teamId/players",
  teamAuth({ permission: "players.register" }),
  registerPlayer
);

// ========================================
// GET TEAM PLAYERS
// GET /api/:teamId/players
// ========================================
router.get(
  "/:teamId/players",
  teamAuth({ permission: "players.view" }),
  getTeamPlayers
);

// ========================================
// GET PLAYER BY ID
// ========================================
router.get(
  "/:teamId/players/:playerId",
  teamAuth({ permission: "players.view" }),
  getPlayerById
);

// ========================================
// UPDATE PLAYER
// ========================================
router.put(
  "/:teamId/players/:playerId",
  teamAuth({ permission: "players.manage" }),
  updatePlayer
);

// ========================================
// UPDATE PLAYER STATUS
// ========================================
router.patch(
  "/:teamId/players/:playerId/status",
  teamAuth("manager"),
  updatePlayerStatus
);

// ========================================
// DEACTIVATE PLAYER
// ========================================
router.delete(
  "/:teamId/players/:playerId",
  teamAuth("manager"),
  deletePlayer
);

module.exports = router;
