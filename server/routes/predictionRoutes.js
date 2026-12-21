
const express = require("express");
const mongoose = require("mongoose");

const Match = require("../models/Match");
const Prediction = require("../models/Prediction");
const User = require("../models/User");

const { verifyToken, verifyAdmin } = require("../middleware/auth");

const router = express.Router();

// =====================================
// SUBMIT FAN PREDICTION
// =====================================
router.post("/:matchId", verifyToken, async (req, res) => {
    try {
        const { predictedRuns, predictedWickets } = req.body;
        const { matchId } = req.params;

        // Validate match ID
        if (!mongoose.Types.ObjectId.isValid(matchId)) {
            return res.status(400).json({
                message: "Invalid match ID"
            });
        }

        // Validate prediction values
        if (
            predictedRuns === undefined ||
            predictedWickets === undefined
        ) {
            return res.status(400).json({
                message: "Runs and wickets prediction are required"
            });
        }

        if (
            !Number.isInteger(predictedRuns) ||
            predictedRuns < 0 ||
            predictedRuns > 36 ||
            !Number.isInteger(predictedWickets) ||
            predictedWickets < 0 ||
            predictedWickets > 10
        ) {
            return res.status(400).json({
                message: "Invalid prediction values"
            });
        }

        // Find match
        const match = await Match.findById(matchId);

        if (!match) {
            return res.status(404).json({
                message: "Match not found"
            });
        }

        // Predictions allowed only during live matches
        if (match.status !== "Live") {
            return res.status(400).json({
                message: "Predictions are available only for live matches"
            });
        }

        // Determine upcoming over
        const overNumber = Math.floor(match.balls / 6) + 1;

        // Create prediction
        const prediction = new Prediction({
            matchId: match._id,
            userId: req.user.userId,
            predictedRuns,
            predictedWickets,
            overNumber
        });

        await prediction.save();

        return res.status(201).json({
            message: "Prediction submitted successfully",
            prediction
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "You have already predicted for this over"
            });
        }

        console.error("Prediction error:", error.message);

        return res.status(500).json({
            message: "Failed to submit prediction"
        });
    }
});

// =====================================
// GET FAN PREDICTIONS FOR A MATCH
// =====================================
router.get("/:matchId", verifyToken, async (req, res) => {
    try {
        const { matchId } = req.params;

        // Validate match ID
        if (!mongoose.Types.ObjectId.isValid(matchId)) {
            return res.status(400).json({
                message: "Invalid match ID"
            });
        }

        const predictions = await Prediction.find({
            matchId,
            userId: req.user.userId
        }).sort({
            overNumber: 1
        });

        return res.json(predictions);

    } catch (error) {
        console.error("Fetch predictions error:", error.message);

        return res.status(500).json({
            message: "Failed to fetch predictions"
        });
    }
});

// =====================================
// SCORE COMPLETED OVER (ADMIN)
// =====================================
router.post(
    "/:matchId/score-over",
    verifyToken,
    verifyAdmin,
    async (req, res) => {
        try {
            const { matchId } = req.params;

            const {
                overNumber,
                actualRuns,
                actualWickets
            } = req.body;

            // Validate match ID
            if (!mongoose.Types.ObjectId.isValid(matchId)) {
                return res.status(400).json({
                    message: "Invalid match ID"
                });
            }

            // Validate actual over result
            if (
                !Number.isInteger(overNumber) ||
                overNumber < 1 ||
                !Number.isInteger(actualRuns) ||
                actualRuns < 0 ||
                !Number.isInteger(actualWickets) ||
                actualWickets < 0 ||
                actualWickets > 10
            ) {
                return res.status(400).json({
                    message: "Invalid over score details"
                });
            }

            // Find match
            const match = await Match.findById(matchId);

            if (!match) {
                return res.status(404).json({
                    message: "Match not found"
                });
            }

            // Find unscored predictions
            const predictions = await Prediction.find({
                matchId,
                overNumber,
                scored: false
            });

            // Calculate points
            for (const prediction of predictions) {
                let points = 0;

                // Exact runs and wickets
                if (
                    prediction.predictedRuns === actualRuns &&
                    prediction.predictedWickets === actualWickets
                ) {
                    points = 10;
                }

                // Exact runs only
                else if (
                    prediction.predictedRuns === actualRuns
                ) {
                    points = 5;
                }

                // Exact wickets only
                else if (
                    prediction.predictedWickets === actualWickets
                ) {
                    points = 3;
                }

                prediction.points = points;
                prediction.scored = true;

                await prediction.save();
            }

            return res.json({
                message: "Over predictions scored successfully",
                scoredPredictions: predictions.length
            });

        } catch (error) {
            console.error("Scoring error:", error.message);

            return res.status(500).json({
                message: "Failed to score predictions"
            });
        }
    }
);

// =====================================
// GET LEADERBOARD
// =====================================
router.get(
    "/leaderboard/:matchId",
    verifyToken,
    async (req, res) => {
        try {
            const { matchId } = req.params;

            // Validate match ID
            if (!mongoose.Types.ObjectId.isValid(matchId)) {
                return res.status(400).json({
                    message: "Invalid match ID"
                });
            }

            const leaderboard = await Prediction.aggregate([
                {
                    $match: {
                        matchId: new mongoose.Types.ObjectId(matchId)
                    }
                },

                {
                    $group: {
                        _id: "$userId",

                        totalPoints: {
                            $sum: "$points"
                        },

                        totalPredictions: {
                            $sum: 1
                        },

                        scoredPredictions: {
                            $sum: {
                                $cond: ["$scored", 1, 0]
                            }
                        }
                    }
                },

                {
                    $sort: {
                        totalPoints: -1,
                        scoredPredictions: -1
                    }
                },

                {
                    $lookup: {
                        from: User.collection.name,
                        localField: "_id",
                        foreignField: "_id",
                        as: "user"
                    }
                },

                {
                    $unwind: "$user"
                },

                {
                    $project: {
                        _id: 0,
                        userId: "$_id",
                        name: "$user.name",
                        totalPoints: 1,
                        totalPredictions: 1,
                        scoredPredictions: 1
                    }
                }
            ]);

            return res.json(leaderboard);

        } catch (error) {
            console.error("Leaderboard error:", error.message);

            return res.status(500).json({
                message: "Failed to fetch leaderboard"
            });
        }
    }
);

module.exports = router;
