
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");

const Tournament = require("../models/Tournament");
const TournamentTeam = require("../models/TournamentTeam");
const TournamentPayment = require("../models/TournamentPayment");
const Team = require("../models/Team");
const Player = require("../models/Player");
const User = require("../models/UserModels");
const CoinTransaction = require("../models/CoinTransaction");
const { NAIRA_PER_COIN } = require("../utils/coinConversion");

const createHttpError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const respondToTransactionError = (res, error) => {
  if (error.status) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
    });
  }

  if (error.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "This team is already registered for the tournament",
    });
  }

  throw error;
};

const refundCoinRegistration = async (
  tournamentTeam,
  session,
  reason
) => {
  const payment = await TournamentPayment.findOne({
    team: tournamentTeam._id,
    paymentMethod: "coins",
    status: { $in: ["verified", "refunded"] },
  }).session(session);

  if (!payment) {
    return 0;
  }

  const coinAmount = Number(
    payment.coinsAmount ?? payment.amount / NAIRA_PER_COIN
  );

  if (!Number.isSafeInteger(coinAmount) || coinAmount <= 0) {
    throw createHttpError(409, "Unable to calculate the coin refund");
  }

  if (payment.status === "refunded") {
    tournamentTeam.paymentStatus = "refunded";
    return coinAmount;
  }

  const user = await User.findByIdAndUpdate(
    payment.payer,
    { $inc: { coins: coinAmount } },
    { new: true, session }
  );

  if (!user) {
    throw createHttpError(
      409,
      "The payment owner no longer exists; coin refund was not processed"
    );
  }

  await CoinTransaction.create(
    [
      {
        user: payment.payer,
        amount: coinAmount,
        type: "REFUND",
        description: `Tournament registration refund: ${reason}`,
        balanceBefore: user.coins - coinAmount,
        balanceAfter: user.coins,
        referenceId: `tournament-refund-${payment._id}`,
      },
    ],
    { session }
  );

  payment.status = "refunded";
  payment.notes = [payment.notes, reason]
    .filter(Boolean)
    .join(" | ");
  await payment.save({ session });

  tournamentTeam.paymentStatus = "refunded";

  return coinAmount;
};

// ======================================
// REGISTER TEAM FOR TOURNAMENT
// ======================================
const registerTeam = asyncHandler(async (req, res) => {
  const { tournamentId } = req.params;

  const {
    teamName,
    teamLogo,
    captainName,
    captainPhone,
    players,
  } = req.body;

  if (!mongoose.isValidObjectId(tournamentId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament ID",
    });
  }

  if (!req.user?._id) {
    return res.status(401).json({
      success: false,
      message: "Please log in first",
    });
  }

  if (!teamName || !teamName.trim()) {
    return res.status(400).json({
      success: false,
      message: "Team name is required",
    });
  }

  if (!captainName || !captainPhone) {
    return res.status(400).json({
      success: false,
      message: "Captain name and phone are required",
    });
  }

  if (!Array.isArray(players) || players.length < 5 || players.length > 7) {
    return res.status(400).json({
      success: false,
      message: "A team must have between 5 and 7 players",
    });
  }

  const tournament = await Tournament.findById(tournamentId);

  if (!tournament) {
    return res.status(404).json({
      success: false,
      message: "Tournament not found",
    });
  }

  if (tournament.status !== "registration_open") {
    return res.status(400).json({
      success: false,
      message: "Tournament registration is not open",
    });
  }

  const now = new Date();

  if (
    tournament.registrationOpens &&
    now < tournament.registrationOpens
  ) {
    return res.status(400).json({
      success: false,
      message: "Registration has not started yet",
    });
  }

  if (
    tournament.registrationCloses &&
    now > tournament.registrationCloses
  ) {
    return res.status(400).json({
      success: false,
      message: "Registration has closed",
    });
  }

  // Check maximum players allowed by tournament
  if (
    tournament.maxPlayersPerTeam &&
    players.length > tournament.maxPlayersPerTeam
  ) {
    return res.status(400).json({
      success: false,
      message: `A team can have a maximum of ${tournament.maxPlayersPerTeam} players`,
    });
  }

  // Check existing captain registration
  const existingCaptain = await TournamentTeam.findOne({
    tournament: tournamentId,
    captain: req.user._id,
  });

  if (existingCaptain) {
    return res.status(409).json({
      success: false,
      message: "You have already registered a team for this tournament",
    });
  }

  // Check existing team name
  const existingTeamName = await TournamentTeam.findOne({
    tournament: tournamentId,
    teamName: teamName.trim(),
  });

  if (existingTeamName) {
    return res.status(409).json({
      success: false,
      message: "This team name is already registered",
    });
  }

  // Check tournament capacity
  const registeredTeams = await TournamentTeam.countDocuments({
    tournament: tournamentId,
    status: { $in: ["pending", "approved"] },
  });

  if (registeredTeams >= tournament.maxTeams) {
    return res.status(400).json({
      success: false,
      message: "Tournament has reached its maximum team capacity",
    });
  }

  const tournamentTeam = await TournamentTeam.create({
    tournament: tournamentId,
    teamName: teamName.trim(),
    teamLogo: teamLogo || "",
    captain: req.user._id,
    captainName: captainName.trim(),
    captainPhone: captainPhone.trim(),
    players,
    registeredBy: req.user._id,
    status: "pending",
    paymentStatus:
      Number(tournament.registrationFee || 0) === 0
        ? "paid"
        : "unpaid",
  });

  return res.status(201).json({
    success: true,
    message: "Team registered successfully. Awaiting approval.",
    tournamentTeam,
  });
});

// ======================================
// REGISTER A CLUB TEAM USING COINS
// ======================================
const registerClubTeam = asyncHandler(async (req, res) => {
  const { tournamentId, teamId } = req.params;
  const { playerIds, captainPhone, referralCode } = req.body || {};

  if (
    !mongoose.isValidObjectId(tournamentId) ||
    !mongoose.isValidObjectId(teamId)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament or team ID",
    });
  }

  if (
    req.isPlatformAdmin ||
    (!req.isTeamOwner && req.teamMembership?.role !== "manager")
  ) {
    return res.status(403).json({
      success: false,
      message: "Only the team's manager can register it for a tournament",
    });
  }

  if (typeof captainPhone !== "string" || !captainPhone.trim()) {
    return res.status(400).json({
      success: false,
      message: "A manager contact phone number is required",
    });
  }

  if (
    referralCode !== undefined &&
    (typeof referralCode !== "string" || referralCode.trim().length > 64)
  ) {
    return res.status(400).json({
      success: false,
      message: "Referral code must be a string of 64 characters or fewer",
    });
  }

  if (
    !Array.isArray(playerIds) ||
    playerIds.length < 5 ||
    playerIds.length > 7 ||
    new Set(playerIds).size !== playerIds.length ||
    playerIds.some((id) => !mongoose.isValidObjectId(id))
  ) {
    return res.status(400).json({
      success: false,
      message: "Select between 5 and 7 different active team players",
    });
  }

  const session = await mongoose.startSession();
  let tournamentTeam;
  let coinBalance = 0;
  let coinsCharged = 0;

  try {
    await session.withTransaction(async () => {
      const [tournament, team, manager] = await Promise.all([
        Tournament.findOne({
          _id: tournamentId,
          published: true,
          visibility: "public",
        }).session(session),
        Team.findById(teamId).session(session),
        User.findById(req.user._id)
          .select("name coins")
          .session(session),
      ]);

      if (!tournament) {
        throw createHttpError(404, "Public tournament not found");
      }

      if (!team || team.approvalStatus !== "approved") {
        throw createHttpError(
          403,
          "Only an approved team can participate"
        );
      }

      if (!manager) {
        throw createHttpError(404, "Team manager account not found");
      }

      if (tournament.status !== "registration_open") {
        throw createHttpError(400, "Tournament registration is not open");
      }

      const now = new Date();
      if (
        (tournament.registrationOpens &&
          now < tournament.registrationOpens) ||
        (tournament.registrationCloses &&
          now > tournament.registrationCloses)
      ) {
        throw createHttpError(400, "Tournament registration is closed");
      }

      const maxPlayers = Math.min(
        7,
        Number(tournament.maxPlayersPerTeam) || 7
      );

      if (playerIds.length > maxPlayers) {
        throw createHttpError(
          400,
          `Select no more than ${maxPlayers} players for this tournament`
        );
      }

      const players = await Player.find({
        _id: { $in: playerIds },
        team: team._id,
        registrationStatus: "active",
      }).session(session);

      const playersById = new Map(
        players.map((player) => [player._id.toString(), player])
      );
      const roster = playerIds.map((id) => playersById.get(id));

      if (roster.some((player) => !player)) {
        throw createHttpError(
          400,
          "Every selected player must be active and belong to this team"
        );
      }

      const [existingTeamEntry, existingCaptainEntry, existingTeamName] =
        await Promise.all([
          TournamentTeam.findOne({
            tournament: tournament._id,
            team: team._id,
          }).session(session),
          TournamentTeam.findOne({
            tournament: tournament._id,
            captain: req.user._id,
          }).session(session),
          TournamentTeam.findOne({
            tournament: tournament._id,
            teamName: team.name,
          }).session(session),
        ]);

      if (existingTeamEntry || existingCaptainEntry || existingTeamName) {
        throw createHttpError(
          409,
          "This team or manager already has an entry in this tournament"
        );
      }

      const registeredTeams = await TournamentTeam.countDocuments({
        tournament: tournament._id,
        status: { $in: ["pending", "approved"] },
      }).session(session);

      if (registeredTeams >= tournament.maxTeams) {
        throw createHttpError(
          400,
          "Tournament has reached its maximum team capacity"
        );
      }

      const registrationFee = Number(tournament.registrationFee || 0);
      const coinCost = registrationFee / NAIRA_PER_COIN;

      if (!Number.isSafeInteger(coinCost) || coinCost < 0) {
        throw createHttpError(
          400,
          "The registration fee must convert to a whole number of coins"
        );
      }

      coinBalance = Number(manager.coins || 0);
      if (coinCost > 0) {
        const debitedManager = await User.findOneAndUpdate(
          {
            _id: manager._id,
            coins: { $gte: coinCost },
          },
          {
            $inc: { coins: -coinCost },
          },
          {
            new: true,
            session,
          }
        );

        if (!debitedManager) {
          throw createHttpError(
            402,
            "Insufficient coin balance to pay the tournament registration fee"
          );
        }

        coinBalance = Number(debitedManager.coins);
        coinsCharged = coinCost;
      }

      const [createdTeamEntry] = await TournamentTeam.create(
        [
          {
            tournament: tournament._id,
            team: team._id,
            teamName: team.name,
            teamLogo: team.logo || "",
            captain: manager._id,
            captainName: manager.name,
            captainPhone: captainPhone.trim(),
            referralCode: referralCode?.trim() || "",
            players: roster.map((player) => ({
              user: player.user || null,
              fullName: player.fullName,
              phone: player.phone || "",
              jerseyNumber: player.jerseyNumber ?? null,
              position: player.position || "utility",
            })),
            registeredPlayers: playerIds,
            registeredBy: manager._id,
            status: "pending",
            paymentStatus: "paid",
          },
        ],
        { session }
      );

      tournamentTeam = createdTeamEntry;

      if (coinCost > 0) {
        const paymentReference = `coin_tournament_${createdTeamEntry._id}`;

        await TournamentPayment.create(
          [
            {
              tournament: tournament._id,
              team: createdTeamEntry._id,
              payer: manager._id,
              amount: registrationFee,
              coinsAmount: coinCost,
              currency: tournament.currency || "NGN",
              paymentMethod: "coins",
              transactionReference: paymentReference,
              status: "verified",
              verifiedAt: now,
              notes: `Paid with ${coinCost} coins at ${NAIRA_PER_COIN} coin per NGN.`,
            },
          ],
          { session }
        );

        await CoinTransaction.create(
          [
            {
              user: manager._id,
              amount: -coinCost,
              type: "TOURNAMENT_REGISTRATION",
              description: `Tournament registration: ${tournament.name}`,
              balanceBefore: coinBalance + coinCost,
              balanceAfter: coinBalance,
              referenceId: `tournament-registration-${createdTeamEntry._id}`,
            },
          ],
          { session }
        );
      }
    });

    return res.status(201).json({
      success: true,
      message: "Team entered the tournament. Awaiting organizer approval.",
      tournamentTeam,
      coinsCharged,
      coinBalance,
    });
  } catch (error) {
    console.error("Register Club Team For Tournament Error:", error);

    if (error.status || error.code === 11000) {
      return respondToTransactionError(res, error);
    }

    throw error;
  } finally {
    await session.endSession();
  }
});

const getClubRegistrations = asyncHandler(async (req, res) => {
  const registrations = await TournamentTeam.find({
    team: req.params.teamId,
  })
    .populate(
      "tournament",
      "name status registrationFee currency startDate registrationOpens registrationCloses"
    )
    .sort({ createdAt: -1 })
    .lean();

  return res.status(200).json({
    success: true,
    registrations,
  });
});


// ======================================
// GET ALL TOURNAMENT TEAMS
// ======================================
const getTournamentTeams = asyncHandler(async (req, res) => {
  const { tournamentId } = req.params;
  const { page = 1, limit = 20, status, paymentStatus } = req.query;

  if (!mongoose.isValidObjectId(tournamentId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament ID",
    });
  }

  const tournament = await Tournament.findById(tournamentId);

  if (!tournament) {
    return res.status(404).json({
      success: false,
      message: "Tournament not found",
    });
  }

  const pageNumber = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(limit) || 20));

  const allowedStatuses = [
    "pending",
    "approved",
    "rejected",
    "withdrawn",
  ];

  const allowedPaymentStatuses = [
    "unpaid",
    "pending",
    "paid",
    "rejected",
    "refunded",
  ];

  const filter = {
    tournament: tournamentId,
  };

  if (status) {
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration status",
      });
    }

    filter.status = status;
  }

  if (paymentStatus) {
    if (!allowedPaymentStatuses.includes(paymentStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment status",
      });
    }

    filter.paymentStatus = paymentStatus;
  }

  const [teams, total] = await Promise.all([
    TournamentTeam.find(filter)
      .populate("captain", "name email")
      .populate("registeredBy", "name email")
      .sort({ createdAt: -1 })
      .skip((pageNumber - 1) * pageSize)
      .limit(pageSize)
      .lean(),

    TournamentTeam.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    teams,
    pagination: {
      total,
      page: pageNumber,
      pages: Math.ceil(total / pageSize),
      limit: pageSize,
    },
  });
});


// ======================================
// GET SINGLE TOURNAMENT TEAM
// ======================================
const getTournamentTeamById = asyncHandler(async (req, res) => {
  const { tournamentId, teamId } = req.params;

  if (
    !mongoose.isValidObjectId(tournamentId) ||
    !mongoose.isValidObjectId(teamId)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament or team ID",
    });
  }

  const tournamentTeam = await TournamentTeam.findOne({
    _id: teamId,
    tournament: tournamentId,
  })
    .populate("captain", "name email")
    .populate("registeredBy", "name email")
    .populate("players.user", "name email")
    .lean();

  if (!tournamentTeam) {
    return res.status(404).json({
      success: false,
      message: "Tournament team not found",
    });
  }

  return res.status(200).json({
    success: true,
    tournamentTeam,
  });
});


// ======================================
// GET MY TEAM REGISTRATION
// ======================================
const getMyTournamentTeam = asyncHandler(async (req, res) => {
  const { tournamentId } = req.params;

  if (!mongoose.isValidObjectId(tournamentId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament ID",
    });
  }

  const tournamentTeam = await TournamentTeam.findOne({
    tournament: tournamentId,
    captain: req.user._id,
  }).lean();

  if (!tournamentTeam) {
    return res.status(404).json({
      success: false,
      message: "You have not registered a team for this tournament",
    });
  }

  return res.status(200).json({
    success: true,
    tournamentTeam,
  });
});


// ======================================
// APPROVE TEAM REGISTRATION
// ======================================
const approveTournamentTeam = asyncHandler(async (req, res) => {
  const { tournamentId, teamId } = req.params;

  if (
    !mongoose.isValidObjectId(tournamentId) ||
    !mongoose.isValidObjectId(teamId)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament or team ID",
    });
  }

  const tournament = await Tournament.findById(tournamentId);

  if (!tournament) {
    return res.status(404).json({
      success: false,
      message: "Tournament not found",
    });
  }

  const tournamentTeam = await TournamentTeam.findOne({
    _id: teamId,
    tournament: tournamentId,
  });

  if (!tournamentTeam) {
    return res.status(404).json({
      success: false,
      message: "Team registration not found",
    });
  }

  if (tournamentTeam.status !== "pending") {
    return res.status(400).json({
      success: false,
      message: "Only pending registrations can be approved",
    });
  }

  // Require payment before approval for paid tournaments.
  if (
    Number(tournament.registrationFee || 0) > 0 &&
    tournamentTeam.paymentStatus !== "paid"
  ) {
    return res.status(400).json({
      success: false,
      message: "Team must complete payment before approval",
    });
  }

  const approvedCount = await TournamentTeam.countDocuments({
    tournament: tournamentId,
    status: "approved",
  });

  if (approvedCount >= tournament.maxTeams) {
    return res.status(400).json({
      success: false,
      message: "Tournament has reached its maximum team capacity",
    });
  }

  tournamentTeam.status = "approved";
  tournamentTeam.approvedBy = req.user._id;
  tournamentTeam.approvedAt = new Date();

  await tournamentTeam.save();

  return res.status(200).json({
    success: true,
    message: "Team approved successfully",
    tournamentTeam,
  });
});


// ======================================
// REJECT TEAM REGISTRATION
// ======================================
const rejectTournamentTeam = asyncHandler(async (req, res) => {
  const { tournamentId, teamId } = req.params;
  const { reason } = req.body || {};

  if (
    !mongoose.isValidObjectId(tournamentId) ||
    !mongoose.isValidObjectId(teamId)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament or team ID",
    });
  }

  if (!reason || !reason.trim()) {
    return res.status(400).json({
      success: false,
      message: "Rejection reason is required",
    });
  }

  const session = await mongoose.startSession();
  let tournamentTeam;
  let coinsRefunded = 0;

  try {
    await session.withTransaction(async () => {
      tournamentTeam = await TournamentTeam.findOne({
        _id: teamId,
        tournament: tournamentId,
      }).session(session);

      if (!tournamentTeam) {
        throw createHttpError(404, "Team registration not found");
      }

      if (tournamentTeam.status !== "pending") {
        throw createHttpError(
          400,
          "Only pending registrations can be rejected"
        );
      }

      tournamentTeam.status = "rejected";
      tournamentTeam.rejectionReason = reason.trim();
      coinsRefunded = await refundCoinRegistration(
        tournamentTeam,
        session,
        `Registration rejected: ${reason.trim()}`
      );
      await tournamentTeam.save({ session });
    });

    return res.status(200).json({
      success: true,
      message: "Team registration rejected",
      tournamentTeam,
      coinsRefunded,
    });
  } catch (error) {
    console.error("Reject Tournament Team Error:", error);

    if (error.status || error.code === 11000) {
      return respondToTransactionError(res, error);
    }

    throw error;
  } finally {
    await session.endSession();
  }
});


// ======================================
// WITHDRAW TEAM REGISTRATION
// ======================================
const withdrawTournamentTeam = asyncHandler(async (req, res) => {
  const { tournamentId } = req.params;

  if (!mongoose.isValidObjectId(tournamentId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament ID",
    });
  }

  if (
    req.teamId &&
    (req.isPlatformAdmin ||
      (!req.isTeamOwner && req.teamMembership?.role !== "manager"))
  ) {
    return res.status(403).json({
      success: false,
      message: "Only the team's manager can withdraw this registration",
    });
  }

  const session = await mongoose.startSession();
  let tournamentTeam;
  let coinsRefunded = 0;

  try {
    await session.withTransaction(async () => {
      tournamentTeam = await TournamentTeam.findOne({
        tournament: tournamentId,
        ...(req.teamId
          ? { team: req.teamId }
          : { captain: req.user._id }),
      }).session(session);

      if (!tournamentTeam) {
        throw createHttpError(404, "Team registration not found");
      }

      if (!["pending", "approved"].includes(tournamentTeam.status)) {
        throw createHttpError(
          400,
          "This registration cannot be withdrawn"
        );
      }

      const tournament = await Tournament.findById(tournamentId).session(
        session
      );
      const competitionHasStarted =
        tournament?.status === "in_progress" ||
        tournament?.status === "completed" ||
        (tournament?.startDate && new Date() >= tournament.startDate);

      if (!tournament || competitionHasStarted) {
        throw createHttpError(
          400,
          "Registration cannot be withdrawn after the competition starts"
        );
      }

      tournamentTeam.status = "withdrawn";
      coinsRefunded = await refundCoinRegistration(
        tournamentTeam,
        session,
        `Registration withdrawn before tournament start: ${tournament.name}`
      );
      await tournamentTeam.save({ session });
    });

    return res.status(200).json({
      success: true,
      message: "Team registration withdrawn successfully",
      tournamentTeam,
      coinsRefunded,
    });
  } catch (error) {
    console.error("Withdraw Tournament Team Error:", error);

    if (error.status || error.code === 11000) {
      return respondToTransactionError(res, error);
    }

    throw error;
  } finally {
    await session.endSession();
  }
});


// ======================================
// REMOVE TEAM REGISTRATION
// ======================================
const removeTournamentTeam = asyncHandler(async (req, res) => {
  const { tournamentId, teamId } = req.params;

  if (
    !mongoose.isValidObjectId(tournamentId) ||
    !mongoose.isValidObjectId(teamId)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid tournament or team ID",
    });
  }

  const tournamentTeam = await TournamentTeam.findOne({
    _id: teamId,
    tournament: tournamentId,
  });

  if (!tournamentTeam) {
    return res.status(404).json({
      success: false,
      message: "Team registration not found",
    });
  }

  if (tournamentTeam.paymentStatus === "paid") {
    return res.status(400).json({
      success: false,
      message: "Paid registrations cannot be deleted. Process a refund or withdrawal instead.",
    });
  }

  await TournamentTeam.deleteOne({
    _id: teamId,
    tournament: tournamentId,
  });

  return res.status(200).json({
    success: true,
    message: "Team registration removed successfully",
  });
});


// ======================================
// EXPORT CONTROLLERS
// ======================================
module.exports = {
  registerTeam,
  registerClubTeam,
  getClubRegistrations,
  getTournamentTeams,
  getTournamentTeamById,
  getMyTournamentTeam,
  approveTournamentTeam,
  rejectTournamentTeam,
  withdrawTournamentTeam,
  removeTournamentTeam,
};
