
const express = require("express");
const Match = require("../models/Match");

const { verifyToken, verifyAdmin } = require("../middleware/auth");

const router = express.Router();

// CREATE MATCH
router.post("/", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const { team1, team2, status } = req.body;

        if (!team1 || !team2) {
            return res.status(400).json({
                message: "Both team names are required"
            });
        }

        const match = new Match({
            team1,
            team2,
            status: status || "Upcoming"
        });

        await match.save();

        res.status(201).json({
            message: "Match created successfully",
            match
        });

    } catch (error) {
        res.status(500).json({
            message: "Failed to create match"
        });
    }
});

// GET ALL MATCHES
router.get("/", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const matches = await Match.find();

        res.json(matches);

    } catch (error) {
        res.status(500).json({
            message: "Failed to fetch matches"
        });
    }
});

// UPDATE MATCH
router.put("/:id", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const match = await Match.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true, runValidators: true }
        );

        if (!match) {
            return res.status(404).json({
                message: "Match not found"
            });
        }

        res.json({
            message: "Match updated successfully",
            match
        });

    } catch (error) {
        res.status(500).json({
            message: "Failed to update match"
        });
    }
});

// DELETE MATCH
router.delete("/:id", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const match = await Match.findByIdAndDelete(req.params.id);

        if (!match) {
            return res.status(404).json({
                message: "Match not found"
            });
        }

        res.json({
            message: "Match deleted successfully"
        });

    } catch (error) {
        res.status(500).json({
            message: "Failed to delete match"
        });
    }
});

module.exports = router;
