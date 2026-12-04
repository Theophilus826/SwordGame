
const TEAM_ROLES = [
  "manager",
  "assistant_manager",
];

// All permissions available within team management.
const TEAM_PERMISSIONS = [
  // Team management
  "team.view",
  "team.update",
  "team.delete",

  // Membership management
  "members.view",
  "members.manage",

  // Staff management
  "staff.view",
  "staff.manage",

  // Player management
  "players.view",
  "players.manage",

  // Player transfers
  "transfers.view",
  "transfers.manage",

  // Tournament participation
  "tournaments.view",
  "tournaments.manage",

  // Matches
  "matches.view",
  "matches.manage",
];

// Default permissions for each administrative role.
const ROLE_PERMISSIONS = {
  manager: [
    "*",
  ],

  assistant_manager: [
    "team.view",
    "members.view",
    "staff.view",
    "staff.manage",
    "players.view",
    "players.manage",
    "transfers.view",
    "transfers.manage",
    "tournaments.view",
    "matches.view",
    "matches.manage",
  ],
};

module.exports = {
  TEAM_ROLES,
  TEAM_PERMISSIONS,
  ROLE_PERMISSIONS,
};
