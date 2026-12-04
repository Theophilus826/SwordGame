
const TEAM_STAFF_ROLES = [
  "team_manager",
  "head_coach",
  "assistant_coach",
  "goalkeeper_coach",
  "fitness_coach",
  "team_secretary",
  "medical_officer",
  "physiotherapist",
  "kit_manager",
  "team_analyst",
  "other_staff",
];

const TEAM_STAFF_PERMISSIONS = [
  "staff.view",
  "staff.manage",

  "players.view",
  "players.manage",

  "matches.view",
  "matches.manage",

  "team.view",
  "team.update",
];

// Default permissions assigned according to staff role.
const ROLE_PERMISSIONS = {
  team_manager: [
    "staff.view",
    "staff.manage",
    "players.view",
    "players.manage",
    "matches.view",
    "matches.manage",
    "team.view",
    "team.update",
  ],

  head_coach: [
    "staff.view",
    "players.view",
    "players.manage",
    "matches.view",
    "matches.manage",
    "team.view",
  ],

  assistant_coach: [
    "players.view",
    "matches.view",
    "matches.manage",
    "team.view",
  ],

  goalkeeper_coach: [
    "players.view",
    "matches.view",
    "team.view",
  ],

  fitness_coach: [
    "players.view",
    "matches.view",
    "team.view",
  ],

  team_secretary: [
    "staff.view",
    "players.view",
    "matches.view",
    "team.view",
  ],

  medical_officer: [
    "players.view",
    "team.view",
  ],

  physiotherapist: [
    "players.view",
    "team.view",
  ],

  kit_manager: [
    "players.view",
    "team.view",
  ],

  team_analyst: [
    "players.view",
    "matches.view",
    "team.view",
  ],

  other_staff: [
    "team.view",
  ],
};

module.exports = {
  TEAM_STAFF_ROLES,
  TEAM_STAFF_PERMISSIONS,
  ROLE_PERMISSIONS,
};
