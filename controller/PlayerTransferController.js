
const mongoose = require("mongoose");

const Player = require("../models/Player");
const Team = require("../models/Team");
const PlayerTransfer = require("../models/PlayerTransfer");
const TeamMembership = require("../models/TeamMembership");

// Check if the user manages the receiving team.
const canManageTeam = async (userId, teamId) => {
  const assignment = await TeamMembership.findOne({
    user: userId,
    team: teamId,
    status: "accepted",
    isActive: true,
    role: { $in: ["manager", "coach"] },
  });

  return assignment;
};

// Create transfer request.
exports.requestTransfer = async (req, res) => {
  try {
    const { playerId, toTeamId, reason } = req.body;

    if (
      !mongoose.isValidObjectId(playerId) ||
      !mongoose.isValidObjectId(toTeamId)
    ) {
      return res.status(400).json({
        message: "Invalid player or team ID",
      });
    }

    const player = await Player.findById(playerId);

    if (!player) {
      return res.status(404).json({
        message: "Player not found",
      });
    }

    const fromTeamId = player.team;

    if (!fromTeamId) {
      return res.status(400).json({
        message: "Player has no registered team",
      });
    }

    if (String(fromTeamId) === String(toTeamId)) {
      return res.status(400).json({
        message: "Player already belongs to this team",
      });
    }

    if (player.registrationStatus !== "active") {
      return res.status(400).json({
        message: "Player is not eligible for transfer",
      });
    }

    const teamAssignment = await canManageTeam(
      req.user._id,
      toTeamId
    );

    if (!teamAssignment) {
      return res.status(403).json({
        message: "You are not authorized to request transfers for this team",
      });
    }

    const receivingTeam = await Team.findOne({
      _id: toTeamId,
      approvalStatus: "approved",
    });

    if (!receivingTeam) {
      return res.status(400).json({
        message: "Receiving team is not approved",
      });
    }

    const existingTransfer = await PlayerTransfer.findOne({
      player: playerId,
      status: "pending",
    });

    if (existingTransfer) {
      return res.status(409).json({
        message: "Player already has a pending transfer",
      });
    }

    // Tournament eligibility check belongs here.
    // See section 7 before enabling final approval.

    const transfer = await PlayerTransfer.create({
      player: playerId,
      fromTeam: fromTeamId,
      toTeam: toTeamId,
      requestedBy: req.user._id,
      requesterRole: teamAssignment.role,
      reason,
      status: "pending",
    });

    const populated = await PlayerTransfer.findById(
      transfer._id
    )
      .populate("player")
      .populate("fromTeam")
      .populate("toTeam")
      .populate("requestedBy");

    return res.status(201).json({
      message: "Transfer request submitted for director approval",
      transfer: populated,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "A pending transfer already exists for this player",
      });
    }

    return res.status(500).json({
      message: error.message,
    });
  }
};

// Director: get all transfer requests.
exports.getAllTransfers = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;

    const filter = {};

    if (status) filter.status = status;

    const transfers = await PlayerTransfer.find(filter)
      .populate("player")
      .populate("fromTeam")
      .populate("toTeam")
      .populate("requestedBy")
      .populate("reviewedBy")
      .sort({ createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit));

    const total = await PlayerTransfer.countDocuments(filter);

    return res.json({
      transfers,
      total,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};

// Manager/coach: get transfers involving their team.
exports.getTeamTransfers = async (req, res) => {
  try {
    const { teamId } = req.params;

    const assignment = await canManageTeam(
      req.user._id,
      teamId
    );

    if (!assignment) {
      return res.status(403).json({
        message: "You cannot access this team's transfers",
      });
    }

    const transfers = await PlayerTransfer.find({
      $or: [
        { fromTeam: teamId },
        { toTeam: teamId },
      ],
    })
      .populate("player")
      .populate("fromTeam")
      .populate("toTeam")
      .populate("requestedBy")
      .populate("reviewedBy")
      .sort({ createdAt: -1 });

    return res.json({ transfers });
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};

// Director: approve transfer.
exports.approveTransfer = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    if (req.user.role !== "director") {
      return res.status(403).json({
        message: "Only the director can approve transfers",
      });
    }

    const { transferId } = req.params;

    if (!mongoose.isValidObjectId(transferId)) {
      return res.status(400).json({
        message: "Invalid transfer ID",
      });
    }

    let approvedTransfer;

    await session.withTransaction(async () => {
      const transfer = await PlayerTransfer.findOne({
        _id: transferId,
        status: "pending",
      }).session(session);

      if (!transfer) {
        throw new Error("Pending transfer not found");
      }

      // Ensure player has not moved since the request.
      const player = await Player.findOne({
        _id: transfer.player,
        team: transfer.fromTeam,
        registrationStatus: "active",
      }).session(session);

      if (!player) {
        throw new Error(
          "Player's current team or registration status has changed"
        );
      }

      const receivingTeam = await Team.findOne({
        _id: transfer.toTeam,
        approvalStatus: "approved",
      }).session(session);

      if (!receivingTeam) {
        throw new Error("Receiving team is no longer approved");
      }

      // Recheck tournament eligibility here before committing.
      // Never rely solely on eligibility checked at request time.

      const updatedPlayer = await Player.updateOne(
        {
          _id: transfer.player,
          team: transfer.fromTeam,
          registrationStatus: "active",
        },
        {
          $set: { team: transfer.toTeam },
        },
        { session }
      );

      if (updatedPlayer.modifiedCount !== 1) {
        throw new Error("Could not update player team");
      }

      transfer.status = "approved";
      transfer.reviewedBy = req.user._id;
      transfer.reviewedAt = new Date();
      transfer.completedAt = new Date();
      transfer.decisionReason = req.body.reason || "";

      await transfer.save({ session });

      approvedTransfer = transfer;
    });

    return res.json({
      message: "Player transfer approved successfully",
      transfer: approvedTransfer,
    });
  } catch (error) {
    return res.status(400).json({
      message: error.message,
    });
  } finally {
    await session.endSession();
  }
};

// Director: reject transfer.
exports.rejectTransfer = async (req, res) => {
  try {
    if (req.user.role !== "director") {
      return res.status(403).json({
        message: "Only the director can reject transfers",
      });
    }

    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      return res.status(400).json({
        message: "Rejection reason is required",
      });
    }

    const transfer = await PlayerTransfer.findOneAndUpdate(
      {
        _id: req.params.transferId,
        status: "pending",
      },
      {
        $set: {
          status: "rejected",
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
          decisionReason: reason.trim(),
        },
      },
      { new: true }
    )
      .populate("player")
      .populate("fromTeam")
      .populate("toTeam");

    if (!transfer) {
      return res.status(404).json({
        message: "Pending transfer not found",
      });
    }

    return res.json({
      message: "Transfer rejected",
      transfer,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};

// Requester cancels their own pending request.
exports.cancelTransfer = async (req, res) => {
  try {
    const transfer = await PlayerTransfer.findOne({
      _id: req.params.transferId,
      status: "pending",
      requestedBy: req.user._id,
    });

    if (!transfer) {
      return res.status(404).json({
        message: "Pending transfer request not found",
      });
    }

    transfer.status = "cancelled";
    await transfer.save();

    return res.json({
      message: "Transfer request cancelled",
      transfer,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};

// Player transfer history.
exports.getPlayerTransferHistory = async (req, res) => {
  try {
    const transfers = await PlayerTransfer.find({
      player: req.params.playerId,
    })
      .populate("fromTeam")
      .populate("toTeam")
      .populate("requestedBy")
      .populate("reviewedBy")
      .sort({ createdAt: -1 });

    return res.json({ transfers });
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};
