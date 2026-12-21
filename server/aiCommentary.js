async function generateAICommentary(matchData) {
    const {
        runs,
        wickets,
        overs,
        runRate,
        outcome,
        team1,
        team2
    } = matchData;

    // Wicket commentary
    if (outcome === "W") {
        return `What a breakthrough! ${team1} vs ${team2}, now ${runs}/${wickets} after ${overs} overs.`;
    }

    // Six commentary
    if (outcome === 6) {
        return `Massive six! The crowd is excited as the score reaches ${runs}/${wickets} after ${overs} overs.`;
    }

    // Four commentary
    if (outcome === 4) {
        return `Beautiful boundary! ${runs}/${wickets} after ${overs} overs. The run rate is ${runRate}.`;
    }

    // Dot ball commentary
    if (outcome === 0) {
        return `A dot ball! Pressure is building. The score remains ${runs}/${wickets} after ${overs} overs.`;
    }

    // General commentary
    return `The batters keep moving! ${team1} vs ${team2}, ${runs}/${wickets} after ${overs} overs, with a run rate of ${runRate}.`;
}

module.exports = generateAICommentary;