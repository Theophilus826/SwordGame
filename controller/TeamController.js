
const mongoose = require("mongoose");

const Team = require("../models/Team");
const TeamMembership = require("../models/TeamMembership");
const TournamentStaff = require("../models/TournamentStaff");
const Player = require("../models/Player");
const Tournament = require("../models/Tournament");
const TournamentTeam = require("../models/TournamentTeam");
const TournamentMatch = require("../models/TournamentMatch");
const PlayerTransfer = require("../models/PlayerTransfer");

// ========================================
// CREATE TEAM
// ========================================
const createTeam = async (req, res) => {
  try {
    const userId = req.user._id;

    const {
      name,
      nickname,
      logo,
      country,
      state,
      city,
      lga,
      community,
      address,
    } = req.body;

    if (
      [name, country, state, city].some(
        (value) => typeof value !== "string" || !value.trim()
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Team name, country, state and city are required",
      });
    }

    if (
      [nickname, logo, lga, community, address].some(
        (value) => value !== undefined && typeof value !== "string"
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Optional team details must be text values",
      });
    }

    const team = await Team.create({
      name: name.trim(),
      nickname: nickname?.trim(),
      logo: req.file?.path || req.file?.secure_url || logo?.trim() || "",
      country: country.trim(),
      state: state.trim(),
      city: city.trim(),
      lga: lga?.trim(),
      community: community?.trim(),
      address: address?.trim(),
      registeredBy: userId,
      approvalStatus: "pending",
    });

    return res.status(201).json({
      success: true,
      message:
        "Team registration submitted. A tournament director must approve it before you are appointed as team manager.",
      team,
    });

  } catch (error) {
    console.error("Create Team Error:", error);

    return res.status(
      error.name === "ValidationError" ? 400 : 500
    ).json({
      success: false,
      message:
        error.name === "ValidationError"
          ? error.message
          : "Failed to register team",
    });
  }
};

// ========================================
// TEAM REGISTRATION REVIEW
// ========================================

const getMyTeamRegistrations = async (req, res) => {
  try {
    const registrations = await Team.find({
      registeredBy: req.user._id,
    })
      .populate("approvedBy", "name email")
      .populate("rejectedBy", "name email")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      registrations,
    });
  } catch (error) {
    console.error("Get My Team Registrations Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch your team registrations",
    });
  }
};

const getPendingTeamRegistrations = async (_req, res) => {
  try {
    const registrations = await Team.find({
      approvalStatus: "pending",
    })
      .populate("registeredBy", "name email phone")
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      registrations,
    });
  } catch (error) {
    console.error("Get Pending Team Registrations Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch pending team registrations",
    });
  }
};

const approveTeamRegistration = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.teamId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid team ID",
    });
  }

  try {
    const team = await Team.findOne({
      _id: req.params.teamId,
      approvalStatus: "pending",
    });

    if (!team) {
      const exists = await Team.exists({
        _id: req.params.teamId,
      });
      const error = new Error(
        exists
          ? "This team registration has already been reviewed"
          : "Team not found"
      );
      error.status = exists ? 409 : 404;
      throw error;
    }

    const managerId = team.registeredBy;
    const activeManager = await TeamMembership.findOne({
      team: team._id,
      role: "manager",
      isActive: true,
    });

    if (
      activeManager &&
      activeManager.user.toString() !== managerId.toString()
    ) {
      const error = new Error(
        "This team already has a different active manager"
      );
      error.status = 409;
      throw error;
    }

    const now = new Date();
    const membership = await TeamMembership.findOne({
      team: team._id,
      user: managerId,
    });

    if (membership) {
      membership.role = "manager";
      membership.status = "accepted";
      membership.isActive = true;
      membership.acceptedAt = membership.acceptedAt || now;
      membership.declinedAt = null;
      membership.assignedBy = req.user._id;
      membership.assignedAt = now;
      membership.updatedBy = req.user._id;
      membership.deactivatedBy = null;
      membership.deactivatedAt = null;
      await membership.save();
    } else {
      await TeamMembership.create({
        team: team._id,
        user: managerId,
        role: "manager",
        status: "accepted",
        isActive: true,
        acceptedAt: now,
        assignedBy: req.user._id,
        assignedAt: now,
      });
    }

    team.approvalStatus = "approved";
    team.approvedBy = req.user._id;
    team.approvedAt = now;
    team.rejectedBy = null;
    team.rejectedAt = null;
    team.rejectionReason = "";
    await team.save();

    return res.status(200).json({
      success: true,
      message: "Team approved and submitter appointed as manager.",
      team,
    });
  } catch (error) {
    console.error("Approve Team Registration Error:", error);

    const statusCode =
      error.status || (error.code === 11000 ? 409 : 500);

    return res.status(statusCode).json({
      success: false,
      message: error.status
        ? error.message
        : error.code === 11000
          ? "A manager appointment already exists for this team"
          : "Failed to approve team registration",
    });
  }
};

const rejectTeamRegistration = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.teamId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid team ID",
    });
  }

  const reason =
    typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

  if (reason.length > 500) {
    return res.status(400).json({
      success: false,
      message: "Rejection reason cannot exceed 500 characters",
    });
  }

  try {
    const team = await Team.findOneAndUpdate(
      {
        _id: req.params.teamId,
        approvalStatus: "pending",
      },
      {
        $set: {
          approvalStatus: "rejected",
          rejectedBy: req.user._id,
          rejectedAt: new Date(),
          rejectionReason: reason,
        },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!team) {
      const exists = await Team.exists({ _id: req.params.teamId });

      return res.status(exists ? 409 : 404).json({
        success: false,
        message: exists
          ? "This team registration has already been reviewed"
          : "Team not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Team registration rejected.",
      team,
    });
  } catch (error) {
    console.error("Reject Team Registration Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to reject team registration",
    });
  }
};


// ========================================
// GET MY TEAMS
// ========================================

const getMyTeams = async (req, res) => {
  try {
    const userId = req.user._id;

    const memberships = await TeamMembership.find({
      user: userId,
      status: "accepted",
      isActive: true,
    })
      .populate("team")
      .sort({ createdAt: -1 })
      .lean();

    const teams = memberships
      .filter(
        (membership) =>
          membership.team &&
          membership.team.approvalStatus === "approved"
      )
      .map((membership) => ({
        ...membership.team,
        membership: {
          _id: membership._id,
          role: membership.role,
          status: membership.status,
          isActive: membership.isActive,
        },
      }));

    return res.status(200).json({
      success: true,
      count: teams.length,
      teams,
    });

  } catch (error) {
    console.error("Get My Teams Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch your teams",
    });
  }
};



// ========================================
// GET ALL TEAMS
// ========================================
const getAllTeams = async (req, res) => {
  try {
    if (req.user.isAdmin !== true) {
      return res.status(403).json({
        success: false,
        message: "Only platform administrators can view all teams",
      });
    }

    const {
      status,
      search,
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {};

    if (
      status &&
      ["pending", "approved", "rejected", "suspended"].includes(status)
    ) {
      filter.approvalStatus = status;
    }

    if (search) {
      filter.name = {
        $regex: search.trim(),
        $options: "i",
      };
    }

    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));

    const [teams, total] = await Promise.all([
      Team.find(filter)
        .populate("registeredBy", "name email")
        .populate("approvedBy", "name email")
        .sort({ createdAt: -1 })
        .skip((pageNumber - 1) * pageSize)
        .limit(pageSize)
        .lean(),

      Team.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      count: teams.length,
      total,
      page: pageNumber,
      pages: Math.ceil(total / pageSize),
      teams,
    });

  } catch (error) {
    console.error("Get All Teams Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch teams",
    });
  }
};


// ========================================
// GET TEAM BY ID
// ========================================
const getTeamById = async (req, res) => {
  try {
    const team = req.team || await Team.findById(req.teamId || req.params.teamId);

    if (!team) {
      return res.status(404).json({
        success: false,
        message: "Team not found",
      });
    }

    return res.status(200).json({
      success: true,
      team,
    });

  } catch (error) {
    console.error("Get Team Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch team",
    });
  }
};


// ========================================
// UPDATE TEAM
// ========================================
const updateTeam = async (req, res) => {
  try {
    const allowedFields = [
      "name",
      "nickname",
      "logo",
      "country",
      "state",
      "city",
      "lga",
      "community",
      "address",
    ];

    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    if (req.file?.path || req.file?.secure_url) {
      updates.logo = req.file.path || req.file.secure_url;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid team fields provided for update",
      });
    }

    const team = await Team.findByIdAndUpdate(
      req.teamId,
      { $set: updates },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!team) {
      return res.status(404).json({
        success: false,
        message: "Team not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Team updated successfully",
      team,
    });

  } catch (error) {
    console.error("Update Team Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update team",
      error: error.message,
    });
  }
};


// ========================================
// GET TEAM FIXTURES
// ========================================
const getTeamFixtures = async (req, res) => {
  try {
    const teamId = req.teamId;

    const tournamentTeams = await TournamentTeam.find({
      team: teamId,
      status: "approved",
    })
      .select("_id tournament team teamName teamLogo registeredPlayers")
      .populate(
        "registeredPlayers",
        "fullName jerseyNumber position registrationStatus photo"
      )
      .lean();

    const tournamentTeamIds = tournamentTeams.map((item) => item._id);

    if (tournamentTeamIds.length === 0) {
      return res.status(200).json({
        success: true,
        fixtures: [],
      });
    }

    const fixtures = await TournamentMatch.find({
      $or: [
        { homeTeam: { $in: tournamentTeamIds } },
        { awayTeam: { $in: tournamentTeamIds } },
      ],
      isBye: false,
    })
      .populate("tournament", "name startDate endDate status")
      .populate({
        path: "homeTeam",
        select: "teamName teamLogo team registeredPlayers",
        populate: {
          path: "registeredPlayers",
          select: "fullName jerseyNumber position registrationStatus photo",
        },
      })
      .populate({
        path: "awayTeam",
        select: "teamName teamLogo team registeredPlayers",
        populate: {
          path: "registeredPlayers",
          select: "fullName jerseyNumber position registrationStatus photo",
        },
      })
      .populate("lineups.player", "fullName jerseyNumber position photo")
      .populate("referee", "name email")
      .sort({ scheduledAt: 1, matchNumber: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      fixtures,
    });
  } catch (error) {
    console.error("Get Team Fixtures Error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch team fixtures",
    });
  }
};

const saveMatchdaySquad = async (req, res) => {
  try {
    const { teamId, matchId } = req.params;
    const { playerIds } = req.body;

    if (!mongoose.isValidObjectId(matchId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid match ID.",
      });
    }

    if (
      !Array.isArray(playerIds) ||
      playerIds.length > 7 ||
      playerIds.some((id) => !mongoose.isValidObjectId(id)) ||
      new Set(playerIds.map(String)).size !== playerIds.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Select up to 7 unique registered players.",
      });
    }

    const match = await TournamentMatch.findById(matchId);

    if (!match || match.isBye) {
      return res.status(404).json({
        success: false,
        message: "Match not found.",
      });
    }

    if (["live", "completed", "cancelled", "walkover"].includes(match.status)) {
      return res.status(400).json({
        success: false,
        message: "The matchday squad can no longer be changed.",
      });
    }

    const registration = await TournamentTeam.findOne({
      team: teamId,
      tournament: match.tournament,
      status: "approved",
      _id: { $in: [match.homeTeam, match.awayTeam] },
    }).select("_id registeredPlayers");

    if (!registration) {
      return res.status(403).json({
        success: false,
        message: "This match is not assigned to your team.",
      });
    }

    const registeredPlayerIds = registration.registeredPlayers.map(String);
    const selectedIds = playerIds.map(String);
    const allRegistered = selectedIds.every((id) =>
      registeredPlayerIds.includes(id)
    );

    if (!allRegistered) {
      return res.status(400).json({
        success: false,
        message: "Squad selections must come from this tournament's roster.",
      });
    }

    const activePlayers = await Player.countDocuments({
      _id: { $in: selectedIds },
      team: teamId,
      registrationStatus: "active",
    });

    if (activePlayers !== selectedIds.length) {
      return res.status(400).json({
        success: false,
        message: "Only active players from your team can be selected.",
      });
    }

    const existingLineups = (match.lineups || []).filter(
      (entry) =>
        entry.team.toString() !== registration._id.toString()
    );

    match.lineups = [
      ...existingLineups,
      ...selectedIds.map((player) => ({
        team: registration._id,
        player,
      })),
    ];
    await match.save();

    await match.populate(
      "lineups.player",
      "fullName jerseyNumber position photo"
    );

    return res.status(200).json({
      success: true,
      message: "Matchday squad saved successfully.",
      data: match,
    });
  } catch (error) {
    console.error("Save Matchday Squad Error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to save matchday squad.",
    });
  }
};

// ========================================
// GET TEAM DASHBOARD
// ========================================
const getTeamDashboard = async (req, res) => {
  try {
    const teamId = req.teamId;

    const now = new Date();

    // Find this team's tournament registrations.
    const tournamentTeams = await TournamentTeam.find({
      team: teamId,
      status: "approved",
    })
      .select("_id tournament teamName teamLogo")
      .lean();

    const tournamentTeamIds = tournamentTeams.map(
      (item) => item._id
    );

    // Find unique tournaments.
    const tournamentIds = [
      ...new Set(
        tournamentTeams.map((item) =>
          item.tournament.toString()
        )
      ),
    ];

    // Upcoming matches involving this team's tournament entries.
    const matchFilter = {
      $or: [
        { homeTeam: { $in: tournamentTeamIds } },
        { awayTeam: { $in: tournamentTeamIds } },
      ],
      scheduledAt: { $gte: now },
      status: "scheduled",
      isBye: false,
    };

    // Run dashboard queries concurrently.
    const [
      totalPlayers,
      upcomingMatches,
      pendingTransfers,
      upcomingFixtures,
    ] = await Promise.all([
      // Active players
      Player.countDocuments({
        team: teamId,
        registrationStatus: "active",
      }),

      // Upcoming fixtures count
      TournamentMatch.countDocuments(matchFilter),

      // Incoming and outgoing pending transfers
      PlayerTransfer.countDocuments({
        $or: [
          { fromTeam: teamId },
          { toTeam: teamId },
        ],
        status: "pending",
      }),

      // Latest five upcoming fixtures
      TournamentMatch.find(matchFilter)
        .populate("tournament", "name startDate status")
        .populate("homeTeam", "teamName teamLogo")
        .populate("awayTeam", "teamName teamLogo")
        .sort({ scheduledAt: 1 })
        .limit(5)
        .lean(),
    ]);

    // Retrieve tournament names.
    const tournaments = await Tournament.find({
      _id: { $in: tournamentIds },
    })
      .select("_id name startDate endDate status logo")
      .sort({ startDate: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      dashboard: {
        team: req.team,

        stats: {
          totalPlayers,
          tournaments: tournamentIds.length,
          upcomingMatches,
          pendingTransfers,
        },

        upcomingFixtures,

        tournaments,

        // No activity model has been supplied yet.
        recentActivities: [],
      },
    });

  } catch (error) {
    console.error("Get Team Dashboard Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch team dashboard",
    });
  }
};

module.exports = {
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
};
