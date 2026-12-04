
const ROLE_PERMISSIONS = {
  super_admin: ["*"],

  chairman: [
    "tournament.view",
    "tournament.update",
    "staff.view",
    "staff.manage",
    "reports.view",
    "reports.export",
  ],

  tournament_director: [
    "tournament.view",
    "tournament.update",
    "teams.view",
    "groups.view",
    "groups.manage",
    "fixtures.view",
    "fixtures.create",
    "fixtures.update",
    "matches.view",
    "matches.manage",
    "standings.view",
    "reports.view",
  ],

  general_secretary: [
    "tournament.view",
    "teams.view",
    "teams.manage",
    "teams.approve",
    "teams.reject",
    "players.view",
    "players.manage",
    "staff.view",
  ],

  technical_director: [
    "groups.view",
    "groups.manage",
    "fixtures.view",
    "fixtures.create",
    "fixtures.update",
    "matches.view",
    "standings.view",
    "standings.manage",
  ],

  competition_coordinator: [
    "groups.view",
    "fixtures.view",
    "fixtures.create",
    "fixtures.update",
    "matches.view",
    "matches.manage",
  ],

  head_of_referees: [
    "referees.view",
    "referees.manage",
    "matches.view",
  ],

  head_of_discipline: [
    "discipline.view",
    "discipline.manage",
    "matches.view",
    "players.view",
  ],

  finance_manager: [
    "payments.view",
    "payments.verify",
    "payments.manage",
    "reports.view",
  ],

  sponsorship_manager: [
    "sponsorship.view",
    "sponsorship.manage",
  ],

  logistics_manager: [
    "logistics.manage",
  ],

  media_manager: [
    "media.manage",
  ],

  security_coordinator: [
    "security.manage",
  ],

  medical_coordinator: [
    "medical.manage",
  ],

  protocol_officer: [
    "logistics.manage",
  ],

  welfare_officer: [
    "welfare.manage",
  ],
};

const COMMITTEE_ROLES = Object.keys(ROLE_PERMISSIONS);
const STAFF_PERMISSIONS = [
  ...new Set(Object.values(ROLE_PERMISSIONS).flat()),
];

module.exports = ROLE_PERMISSIONS;
module.exports.COMMITTEE_ROLES = COMMITTEE_ROLES;
module.exports.STAFF_PERMISSIONS = STAFF_PERMISSIONS;
