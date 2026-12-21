
const mongoose = require("mongoose");

const predictionSchema = new mongoose.Schema({
    matchId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Match",
        required: true
    },

    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    predictedRuns: {
        type: Number,
        required: true,
        min: 0,
        max: 36
    },

    predictedWickets: {
        type: Number,
        required: true,
        min: 0,
        max: 10
    },

    overNumber: {
        type: Number,
        required: true
    },

    points: {
        type: Number,
        default: 0
    },

    scored: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

// One prediction per user per match per over
predictionSchema.index(
    { matchId: 1, userId: 1, overNumber: 1 },
    { unique: true }
);

module.exports = mongoose.model("Prediction", predictionSchema);
