
const TournamentTeam = require("../models/TournamentTeam");
const TournamentMatch = require("../models/TournamentMatch");

const checkPlayerTransferEligibility = async (
  playerId,
  fromTeamId,
  toTeamId
) => {
  const notes = [];

  // Find active tournament registrations involving
  // the player's current team.
  const registrations = await TournamentTeam.find({
    team: fromTeamId,
    status: "approved",
  });

  for (const registration of registrations) {
    const tournamentId = registration.tournament;

    // Check whether the player has appeared in a
    // match for this team in this tournament.
    // Adapt this query to your actual match/result schema.
    const hasPlayed = await TournamentMatch.exists({
      tournament: tournamentId,
      $or: [
        { homeTeam: fromTeamId },
        { awayTeam: fromTeamId },
      ],
      "lineups.player": playerId,
    });

    if (hasPlayed) {
      notes.push(
        `Player has already participated in tournament ${tournamentId}`
      );
    }
  }

  return {
    eligible: notes.length === 0,
    notes,
  };
};

module.exports = checkPlayerTransferEligibility;
