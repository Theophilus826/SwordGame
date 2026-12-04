
const express = require("express");
const router = express.Router();

const { protect } = require("../middleware/AuthMiddleware");

const {
  requestTransfer,
  getAllTransfers,
  getTeamTransfers,
  approveTransfer,
  rejectTransfer,
  cancelTransfer,
  getPlayerTransferHistory,
} = require("../controller/PlayerTransferController");

const requireDirector = (req, res, next) => {
  if (req.user?.role !== "director") {
    return res.status(403).json({
      message: "Director access required",
    });
  }

  next();
};

// All routes require authentication.
router.use(protect);

// Manager/coach requests a transfer.
router.post("/request", requestTransfer);

// Director dashboard.
router.get("/director", requireDirector, getAllTransfers);

// Team dashboard.
router.get("/team/:teamId", getTeamTransfers);

// Director decisions.
router.patch(
  "/:transferId/approve",
  requireDirector,
  approveTransfer
);

router.patch(
  "/:transferId/reject",
  requireDirector,
  rejectTransfer
);

// Requester cancels pending transfer.
router.patch("/:transferId/cancel", cancelTransfer);

// Player history.
// Add an authorization check before exposing personal records.
router.get(
  "/player/:playerId/history",
  getPlayerTransferHistory
);

module.exports = router;
