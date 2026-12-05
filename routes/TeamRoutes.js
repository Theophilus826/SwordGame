
const express = require("express");
const router = express.Router();

const {
  createTeam,
  getMyTeamRegistrations,
  getPendingTeamRegistrations,
  approveTeamRegistration,
  rejectTeamRegistration,
  getMyTeams,
  getAllTeams,
  getTeamById,
  getTeamDashboard,
  getTeamFixtures,
  saveMatchdaySquad,
  updateTeam,
} = require("../controller/TeamController");

const { protect } = require("../middleware/AuthMiddleware");
const teamAuth = require("../middleware/TeamAuth");
const TournamentStaff = require("../models/TournamentStaff");
const upload = require("../middleware/Upload");

// All routes require authentication
router.use(protect);

const requireTournamentDirector = async (req, res, next) => {
  try {
    const appointment = await TournamentStaff.exists({
      user: req.user._id,
      role: "tournament_director",
      status: "accepted",
      isActive: true,
    });

    if (!appointment) {
      return res.status(403).json({
        success: false,
        message: "Active tournament director appointment required",
      });
    }

    return next();
  } catch (error) {
    console.error("Team Registration Authorization Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify director permissions",
    });
  }
};

// Register a new team
router.post("/", (req, res, next) => {
  if (!req.is("multipart/form-data")) {
    return next();
  }

  upload.single("logo")(req, res, (error) => {
    if (!error) return next();

    console.error("Team logo upload error:", error);

    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Team logo must be 10 MB or smaller"
        : error.message || "Unable to upload team logo";

    return res.status(400).json({
      success: false,
      message,
    });
  });
}, createTeam);

// Get teams belonging to logged-in user
router.get("/my-teams", getMyTeams);

// Registrants can track their submissions.
router.get("/my-registrations", getMyTeamRegistrations);

// Active tournament directors review and decide on new team registrations.
router.get(
  "/registrations/pending",
  requireTournamentDirector,
  getPendingTeamRegistrations
);
router.patch(
  "/registrations/:teamId/approve",
  requireTournamentDirector,
  approveTeamRegistration
);
router.patch(
  "/registrations/:teamId/reject",
  requireTournamentDirector,
  rejectTeamRegistration
);

// Get all teams (platform admin only)
router.get("/", getAllTeams);

// Team dashboard
router.get(
  "/:teamId/dashboard",
  teamAuth({ permission: "team.view" }),
  getTeamDashboard
);

router.get(
  "/:teamId/fixtures",
  teamAuth({ permission: "team.view" }),
  getTeamFixtures
);

router.put(
  "/:teamId/matches/:matchId/squad",
  teamAuth({ permission: "matches.manage" }),
  saveMatchdaySquad
);

// Get a particular team
router.get(
  "/:teamId",
  teamAuth({ permission: "team.view" }),
  getTeamById
);

// Update team details
router.put("/:teamId", (req, res, next) => {
  if (!req.is("multipart/form-data")) {
    return next();
  }

  upload.single("logo")(req, res, (error) => {
    if (!error) return next();

    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Team logo must be 10 MB or smaller"
        : error.message || "Unable to upload team logo";

    return res.status(400).json({
      success: false,
      message,
    });
  });
}, teamAuth({ permission: "team.update" }), updateTeam);

module.exports = router;
