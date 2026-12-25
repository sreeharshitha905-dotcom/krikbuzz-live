
const mongoose = require("mongoose");

const matchSchema = new mongoose.Schema({
    team1: {
        type: String,
        required: true
    },

    team2: {
        type: String,
        required: true
    },

    status: {
        type: String,
        enum: ["Upcoming", "Live", "Completed"],
        default: "Upcoming"
    },

    // Current innings: 1 or 2
    innings: {
        type: Number,
        default: 1
    },

    // Score of the first innings
    firstInningsScore: {
        type: Number,
        default: null
    },

    // Current innings score
    runs: {
        type: Number,
        default: 0
    },

    wickets: {
        type: Number,
        default: 0
    },

    balls: {
        type: Number,
        default: 0
    }
}, {
    timestamps: true
});

module.exports = mongoose.model("Match", matchSchema);
