
const express = require("express");
const router = express.Router();

const {
    createClaim,
    getMyClaims,
    getReceivedClaims,
    getReceivedFoundNotifications,
    updateClaimStatus,
    updateFoundNotificationStatus,
    createFoundNotification,
    completeFoundNotification
} = require("../controllers/claimController");

const authMiddleware = require("../middleware/authMiddleware");

// Submit a new claim
router.post("/", authMiddleware, createClaim);

// Notify the owner that someone found their lost item
router.post("/found-notification", authMiddleware, createFoundNotification);

// Get claims submitted by the logged-in user
router.get("/my", authMiddleware, getMyClaims);

// Get claims received by the logged-in finder
router.get("/received", authMiddleware, getReceivedClaims);
// Get found notifications received for the logged-in user's Lost Items
router.get("/found-notifications/received",authMiddleware,getReceivedFoundNotifications);
// Update a claim status
router.patch("/:id/status", authMiddleware, updateClaimStatus);

// Allow the Lost Item owner to accept or reject a found notification
router.patch(
    "/found-notifications/:id/status",
    authMiddleware,
    updateFoundNotificationStatus
);

router.patch(
    "/found-notifications/:id/complete",
    authMiddleware,
    completeFoundNotification
);
module.exports = router;
