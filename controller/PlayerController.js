
const mongoose = require("mongoose");
const User = require("../models/UserModels");
const Player = require("../models/Player");
const Team = require("../models/Team");

// ========================================
// REGISTER PLAYER
// ========================================

const registerPlayer = async (req, res) => {
  try {
    const teamId = req.teamId;
    const registeredBy = req.user._id;

    const {
      userId,
      user,
      dateOfBirth,
      jerseyNumber,
      position,
      photo,
      registrationNumber,
    } = req.body;

    // Accept userId as the preferred field.
    // Also support user for compatibility with older frontend code.
    const selectedUserId = userId || user;

    // Existing registered user is mandatory
    if (
      !selectedUserId ||
      !mongoose.isValidObjectId(selectedUserId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please select an existing registered user",
      });
    }

    if (!mongoose.isValidObjectId(teamId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid team ID",
      });
    }

    // Confirm team exists
    const team = await Team.findById(teamId).select("_id");

    if (!team) {
      return res.status(404).json({
        success: false,
        message: "Team not found",
      });
    }

    // Find selected registered user
    const selectedUser = await User.findById(selectedUserId)
      .select("_id name phone");

    if (!selectedUser) {
      return res.status(404).json({
        success: false,
        message: "Selected registered user not found",
      });
    }

    // Prevent duplicate player registration for this team
    const existingPlayer = await Player.findOne({
      user: selectedUser._id,
      team: teamId,
    });

    if (existingPlayer) {
      return res.status(409).json({
        success: false,
        message: "This user is already registered in this team",
      });
    }

    // Validate date of birth
    let parsedDate = null;

    if (dateOfBirth) {
      parsedDate = new Date(dateOfBirth);

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate > new Date()
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid date of birth",
        });
      }
    }

    // Validate jersey number
    let parsedJerseyNumber = null;

    if (jerseyNumber !== undefined &&
        jerseyNumber !== null &&
        jerseyNumber !== "") {
      parsedJerseyNumber = Number(jerseyNumber);

      if (
        !Number.isInteger(parsedJerseyNumber) ||
        parsedJerseyNumber < 1 ||
        parsedJerseyNumber > 99
      ) {
        return res.status(400).json({
          success: false,
          message: "Jersey number must be between 1 and 99",
        });
      }
    }

    // Create player linked to the existing User
    const player = await Player.create({
      user: selectedUser._id,

      // Automatically use registered account details
      fullName: selectedUser.name,
      phone: selectedUser.phone || "",

      dateOfBirth: parsedDate,
      jerseyNumber: parsedJerseyNumber,
      position: position || "utility",
      photo: photo || "",
      registrationNumber: registrationNumber || undefined,

      team: teamId,
      registeredBy,
      registrationStatus: "active",
    });

    const populatedPlayer = await Player.findById(player._id)
      .populate("user", "name email phone avatar")
      .populate("registeredBy", "name email")
      .populate("team", "name logo");

    return res.status(201).json({
      success: true,
      message: "Player registered successfully",
      player: populatedPlayer,
    });

  } catch (error) {
    console.error("Register Player Error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This registration number, jersey number, or player registration is already in use",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to register player",
    });
  }
};



// ========================================
// GET TEAM PLAYERS
// ========================================
const getTeamPlayers = async (req, res) => {
  try {
    const teamId = req.teamId;

    const {
      search,
      position,
      status,
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {
      team: teamId,
    };

    if (status && ["active", "suspended", "inactive"].includes(status)) {
      filter.registrationStatus = status;
    }

    if (
      position &&
      ["goalkeeper", "defender", "midfielder", "forward", "utility"].includes(position)
    ) {
      filter.position = position;
    }

    if (search) {
      filter.fullName = {
        $regex: search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    }

    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));

    const [players, total] = await Promise.all([
      Player.find(filter)
        .populate("user", "name email")
        .populate("registeredBy", "name email")
        .sort({ fullName: 1 })
        .skip((pageNumber - 1) * pageSize)
        .limit(pageSize)
        .lean(),

      Player.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      count: players.length,
      total,
      page: pageNumber,
      pages: Math.ceil(total / pageSize),
      players,
    });

  } catch (error) {
    console.error("Get Team Players Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch team players",
    });
  }
};


// ========================================
// GET PLAYER BY ID
// ========================================
const getPlayerById = async (req, res) => {
  try {
    const { playerId } = req.params;

    if (!mongoose.isValidObjectId(playerId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid player ID",
      });
    }

    const player = await Player.findOne({
      _id: playerId,
      team: req.teamId,
    })
      .populate("user", "name email")
      .populate("registeredBy", "name email")
      .populate("team", "name logo registrationNumber");

    if (!player) {
      return res.status(404).json({
        success: false,
        message: "Player not found in this team",
      });
    }

    return res.status(200).json({
      success: true,
      player,
    });

  } catch (error) {
    console.error("Get Player Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch player",
    });
  }
};


// ========================================
// UPDATE PLAYER
// ========================================
const updatePlayer = async (req, res) => {
  try {
    const { playerId } = req.params;

    if (!mongoose.isValidObjectId(playerId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid player ID",
      });
    }

    const allowedFields = [
      "fullName",
      "phone",
      "dateOfBirth",
      "jerseyNumber",
      "position",
      "photo",
    ];

    const updates = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (updates.fullName !== undefined) {
      if (
        typeof updates.fullName !== "string" ||
        !updates.fullName.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Player full name cannot be empty",
        });
      }

      updates.fullName = updates.fullName.trim();
    }

    if (updates.dateOfBirth !== undefined) {
      if (updates.dateOfBirth === null || updates.dateOfBirth === "") {
        updates.dateOfBirth = null;
      } else {
        const parsedDate = new Date(updates.dateOfBirth);

        if (
          Number.isNaN(parsedDate.getTime()) ||
          parsedDate > new Date()
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid date of birth",
          });
        }

        updates.dateOfBirth = parsedDate;
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid player fields provided",
      });
    }

    const player = await Player.findOneAndUpdate(
      {
        _id: playerId,
        team: req.teamId,
      },
      { $set: updates },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!player) {
      return res.status(404).json({
        success: false,
        message: "Player not found in this team",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Player updated successfully",
      player,
    });

  } catch (error) {
    console.error("Update Player Error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This jersey number is already in use",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update player",
    });
  }
};


// ========================================
// UPDATE PLAYER STATUS
// ========================================
const updatePlayerStatus = async (req, res) => {
  try {
    const { playerId } = req.params;
    const { registrationStatus } = req.body;

    if (!mongoose.isValidObjectId(playerId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid player ID",
      });
    }

    const allowedStatuses = [
      "active",
      "suspended",
      "inactive",
    ];

    if (!allowedStatuses.includes(registrationStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid player status",
      });
    }

    const player = await Player.findOneAndUpdate(
      {
        _id: playerId,
        team: req.teamId,
      },
      {
        $set: {
          registrationStatus,
        },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!player) {
      return res.status(404).json({
        success: false,
        message: "Player not found in this team",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Player ${registrationStatus} successfully`,
      player,
    });

  } catch (error) {
    console.error("Update Player Status Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update player status",
    });
  }
};


// ========================================
// DELETE PLAYER
// ========================================
const deletePlayer = async (req, res) => {
  try {
    const { playerId } = req.params;

    if (!mongoose.isValidObjectId(playerId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid player ID",
      });
    }

    const player = await Player.findOneAndUpdate(
      {
        _id: playerId,
        team: req.teamId,
      },
      {
        $set: {
          registrationStatus: "inactive",
        },
      },
      {
        new: true,
      }
    );

    if (!player) {
      return res.status(404).json({
        success: false,
        message: "Player not found in this team",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Player deactivated successfully",
      player,
    });

  } catch (error) {
    console.error("Delete Player Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to deactivate player",
    });
  }
};


const searchRegisteredUsers = async (req, res) => {
  try {
    const search = String(req.query.search || "").trim();

    if (search.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Enter at least 2 characters to search",
      });
    }

    const safeSearch = search.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );

    const users = await User.find({
      $or: [
        { name: { $regex: safeSearch, $options: "i" } },
        { email: { $regex: safeSearch, $options: "i" } },
        { phone: { $regex: safeSearch, $options: "i" } },
      ],
    })
      .select("_id name email phone avatar isVerified")
      .sort({ name: 1 })
      .limit(20)
      .lean();

    return res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error) {
    console.error("Search Registered Users Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to search registered users",
    });
  }
};

module.exports = {
  searchRegisteredUsers,
  registerPlayer,
  getTeamPlayers,
  getPlayerById,
  updatePlayer,
  updatePlayerStatus,
  deletePlayer,
};
