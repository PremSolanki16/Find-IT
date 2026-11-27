const Claim = require("../models/Claim");
const Item = require("../models/Item");
const Conversation = require("../models/Conversation");
const Notification = require("../models/Notification");

// Deliver a saved notification to its recipient through Socket.IO
const emitNotification = (req, notification) => {
    const io = req.app.get("io");

    if (!io) {
        return;
    }

    io.to(`user:${notification.recipientId.toString()}`).emit(
        "new_notification",
        notification
    );
};


// Create a new claim for a found item

const createClaim = async (req, res) => {
    try {
        const { itemId, answers } = req.body;

        if (!itemId || !Array.isArray(answers) || answers.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Item ID and verification answers are required"
            });
        }

        const item = await Item.findById(itemId);

        if (!item || item.status === "removed" || item.status === "closed") {
            return res.status(404).json({
                success: false,
                message: "Item not found or unavailable"
            });
        }

        if (item.type !== "found") {
            return res.status(400).json({
                success: false,
                message: "Claims can only be submitted for found items"
            });
        }

        if (item.createdBy.toString() === req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You cannot claim your own item"
            });
        }

        if (item.status !== "open") {
            return res.status(400).json({
                success: false,
                message: "This item is not currently accepting claims"
            });
        }

        // Get verification questions from the finder's saved private clues
        const verificationClues = (item.privateClues || []).filter(
            clue =>
                clue &&
                typeof clue === "object" &&
                typeof clue.question === "string" &&
                clue.question.trim() &&
                typeof clue.expectedAnswer === "string" &&
                clue.expectedAnswer.trim()
        );

        if (verificationClues.length === 0) {
            return res.status(409).json({
                success: false,
                message: "Verification questions are not available for this item"
            });
        }

        // Require exactly one non-empty answer for every saved question
        if (
            answers.length !== verificationClues.length ||
            answers.some(
                entry =>
                    !entry ||
                    typeof entry.answer !== "string" ||
                    !entry.answer.trim()
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Please answer every verification question"
            });
        }

        const existingClaim = await Claim.findOne({
            itemId,
            claimantId: req.user.id,
            status: { $in: ["pending", "accepted"] }
        });

        if (existingClaim) {
            return res.status(409).json({
                success: false,
                message: "You already have an active claim for this item"
            });
        }

        // Use authoritative question text from the database.
        // Never expose or store the finder's expected answers in the claim.
        const verifiedAnswers = verificationClues.map((clue, index) => ({
            question: clue.question.trim(),
            answer: answers[index].answer.trim()
        }));

        const claim = await Claim.create({
            itemId,
            claimantId: req.user.id,
            answers: verifiedAnswers
        });

        item.status = "claim_pending";
        await item.save();

        // Notify the finder when someone submits a claim
        const notification = await Notification.create({
            recipientId: item.createdBy,
            type: "claim_received",
            title: "New claim received",
            body: `Someone submitted a claim for your item: ${item.title}`,
            relatedItemId: item._id,
            relatedClaimId: claim._id
        });

        // Deliver the notification in real time
        emitNotification(req, notification);

        return res.status(201).json({
            success: true,
            message: "Claim submitted successfully",
            claim
        });
    } catch (error) {
        console.error("Create Claim Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to submit claim"
        });
    }
};


// Create a found notification for an existing lost item
const createFoundNotification = async (req, res) => {
    try {
        const { itemId } = req.body;

        // Validate item ID
        if (!itemId || !require("mongoose").isValidObjectId(itemId)) {
            return res.status(400).json({
                success: false,
                message: "A valid item ID is required"
            });
        }

        const item = await Item.findById(itemId);

        // Verify that the item exists and is a lost item
        if (!item || item.type !== "lost") {
            return res.status(404).json({
                success: false,
                message: "Lost item not found"
            });
        }

        // Only open lost items can receive found notifications
        if (item.status !== "open") {
            return res.status(400).json({
                success: false,
                message: "This lost item is not currently accepting notifications"
            });
        }

        // Prevent the owner from reporting their own item
        if (item.createdBy.toString() === req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You cannot report your own lost item"
            });
        }

        // Prevent duplicate active notifications from the same user
        const existingNotification = await Claim.findOne({
            itemId,
            claimantId: req.user.id,
            flowType: "found_notification",
            status: { $in: ["pending", "accepted"] }
        });

        if (existingNotification) {
            return res.status(409).json({
                success: false,
                message: "You have already reported finding this item"
            });
        }

        // Save the new interaction in the existing Claims collection
        const foundNotification = await Claim.create({
            itemId,
            claimantId: req.user.id,
            flowType: "found_notification",
            answers: []
        });

        // Notify the owner of the lost item
        const notification = await Notification.create({
            recipientId: item.createdBy,
            type: "found_notification_received",
            title: "Someone found your lost item",
            body: `Someone reported finding your item: ${item.title}`,
            relatedItemId: item._id,
            relatedClaimId: foundNotification._id
        });

        // Send the notification in real time
        emitNotification(req, notification);

        return res.status(201).json({
            success: true,
            message: "The item owner has been notified",
            foundNotification
        });

    } catch (error) {
        console.error("Create Found Notification Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to notify the item owner"
        });
    }
};

// Get claims submitted by the logged-in user
const getMyClaims = async (req, res) => {
    try {
        const claims = await Claim.find({
            claimantId: req.user.id
        })
            .populate({
                path: "itemId",
                select: "-privateClues",
                populate: {
                    path: "createdBy",
                    select: "name email avatarUrl"
                }
            })
            .populate("claimantId", "name email avatarUrl")
            .populate("reviewedBy", "name email avatarUrl")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: claims.length,
            claims
        });
    } catch (error) {
        console.error("Get My Claims Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch your claims"
        });
    }
};

// Get claims received for items posted by the logged-in finder
const getReceivedClaims = async (req, res) => {
    try {
        const items = await Item.find({
            createdBy: req.user.id
        }).select("_id");

        const itemIds = items.map((item) => item._id);

        const claims = await Claim.find({
            itemId: { $in: itemIds }
        })
            .populate({
                path: "itemId",
                select: "-privateClues",
                populate: {
                    path: "createdBy",
                    select: "name email avatarUrl"
                }
            })
            .populate("claimantId", "name email avatarUrl")
            .populate("reviewedBy", "name email avatarUrl")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: claims.length,
            claims
        });
    } catch (error) {
        console.error("Get Received Claims Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch received claims"
        });
    }
};



//Get all found notifications received for the logged-in user's Lost Items
const getReceivedFoundNotifications = async (req, res) => {
    try {
        // Find only Lost Items posted by the currently logged-in user
        const lostItems = await Item.find({
            createdBy: req.user.id,
            type: "lost"
        }).select("_id");

        // Extract the Lost Item IDs so we can find matching found notifications
        const itemIds = lostItems.map(item => item._id);

        // Find notifications linked to those Lost Items
        const notifications = await Claim.find({
            itemId: { $in: itemIds },
            flowType: "found_notification"
        })
            // Populate item details but hide private verification clues
            .populate({
                path: "itemId",
                select: "-privateClues"
            })
            // Get basic profile details of the user who reported finding the item
            .populate("claimantId", "name email avatarUrl")
            // Show the newest notifications first
            .sort({ createdAt: -1 });

        // Return the notifications to the frontend
        return res.status(200).json({
            success: true,
            count: notifications.length,
            notifications
        });

    } catch (error) {
        // Log the actual error for debugging
        console.error("Get Received Found Notifications Error:", error);

        // Send a safe error message to the frontend
        return res.status(500).json({
            success: false,
            message: "Failed to fetch found notifications"
        });
    }
};

// Update a claim status based on the logged-in user's permissions
const updateClaimStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const reviewNote = req.body.reviewNote ?? "";

        const allowedStatuses = [
            "accepted",
            "rejected",
            "cancelled",
            "completed"
        ];

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid claim status"
            });
        }
        // Validate the review note
        if (typeof reviewNote !== "string") {
            return res.status(400).json({
                success: false,
                message: "Review note must be a string"
            });
        
        }

        // Validate the claim ID before querying MongoDB
        if (!require("mongoose").isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid claim ID"
            });
        }

        const claim = await Claim.findById(id).populate("itemId");

        if (!claim || !claim.itemId) {
            return res.status(404).json({
                success: false,
                message: "Claim not found"
            });
        }

        const isFinder =
            claim.itemId.createdBy.toString() === req.user.id;

        const isClaimant =
            claim.claimantId.toString() === req.user.id;

        const isAdmin = req.user.role === "admin";

        if (status === "cancelled") {
            if (!isClaimant || claim.status !== "pending") {
                return res.status(403).json({
                    success: false,
                    message: "You cannot cancel this claim"
                });
            }
        } else if (status === "accepted" || status === "rejected") {
            if ((!isFinder && !isAdmin) || claim.status !== "pending") {
                return res.status(403).json({
                    success: false,
                    message: "You cannot review this claim"
                });
            }
        } else if (status === "completed") {
            if ((!isFinder && !isAdmin) || claim.status !== "accepted") {
                return res.status(403).json({
                    success: false,
                    message: "Only an accepted claim can be completed by the finder"
                });
            }
        }

        claim.status = status;

        if (status === "accepted" || status === "rejected") {
            claim.reviewedBy = req.user.id;
            claim.reviewNote = reviewNote.trim();
        }

        await claim.save();
        // Notify the claimant when their claim is accepted or rejected
        if (status === "accepted" || status === "rejected") {
            const notification = await Notification.create({
                recipientId: claim.claimantId,
                type: status === "accepted" ? "claim_accepted" : "claim_rejected",
                title: status === "accepted" ? "Claim accepted" : "Claim rejected",
                body: status === "accepted"
                    ? `Your claim for ${claim.itemId.title} has been accepted`
                    : `Your claim for ${claim.itemId.title} has been rejected`,
                relatedItemId: claim.itemId._id,
                relatedClaimId: claim._id
            });

            // Deliver the notification in real time
            emitNotification(req, notification);
        }
        // Create one conversation when a claim is accepted
        if (status === "accepted") {
            await Conversation.findOneAndUpdate(
                { claimId: claim._id },
                {
                    $setOnInsert: {
                        claimId: claim._id,
                        itemId: claim.itemId._id,
                        participantIds: [
                            claim.itemId.createdBy,
                            claim.claimantId
                        ]
                    }
                },
                {
                    new: true,
                    upsert: true,
                    setDefaultsOnInsert: true
                }
            );
        }

        if (status === "completed") {
            claim.itemId.status = "returned";
            await claim.itemId.save();
        }

        if (status === "rejected" || status === "cancelled") {
            const otherActiveClaim = await Claim.findOne({
                itemId: claim.itemId._id,
                status: { $in: ["pending", "accepted"] }
            });

            if (!otherActiveClaim) {
                claim.itemId.status = "open";
                await claim.itemId.save();
            }
        }

        const updatedClaim = await Claim.findById(id)
            .populate({
                path: "itemId",
                select: "-privateClues",
                populate: {
                    path: "createdBy",
                    select: "name email avatarUrl"
                }
            })
            .populate("claimantId", "name email avatarUrl")
            .populate("reviewedBy", "name email avatarUrl");

        return res.status(200).json({
            success: true,
            message: "Claim status updated successfully",
            claim: updatedClaim
        });
    } catch (error) {
        console.error("Update Claim Status Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update claim status"
        });
    }
};

module.exports = {
    createClaim,
    getMyClaims,
    createFoundNotification,
    getReceivedClaims,
    updateClaimStatus,
    getReceivedFoundNotifications
};
