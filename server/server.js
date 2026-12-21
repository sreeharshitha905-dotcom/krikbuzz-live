
require("dotenv").config();

const mongoose = require("mongoose");
const express = require("express");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");

// Authentication routes
const authRoutes = require("./routes/auth");

// Match management routes
const matchRoutes = require("./routes/matchRoutes");

// Prediction routes
const predictionRoutes = require("./routes/predictionRoutes");

// Models
const Match = require("./models/Match");
const Prediction = require("./models/Prediction");

// Authentication middleware
const { verifyToken, verifyAdmin } = require("./middleware/auth");

// OpenAI commentary function
const generateAICommentary = require("./aiCommentary");

// Express app
const app = express();
const server = http.createServer(app);

// Middleware
app.use(cors());
app.use(express.json());

// Connect routes
app.use("/api/auth", authRoutes);
app.use("/api/matches/manage", matchRoutes);
app.use("/api/predictions", predictionRoutes);

// Socket.IO
const io = new Server(server, {
    cors: {
        origin: "http://localhost:5173"
    }
});

// Current live match
let match = {
    id: null,
    team1: "",
    team2: "",
    status: "Upcoming",
    runs: 0,
    wickets: 0,
    balls: 0,
    feed: []
};

// Simulator state
let simulatorRunning = false;
let simulatorBusy = false;

// Track score at the beginning of each over
let overStartRuns = 0;
let overStartWickets = 0;

// Health API
app.get("/api/health", (req, res) => {
    res.json({
        status: "ok"
    });
});

// Get current live match
app.get("/api/matches", (req, res) => {
    res.json(match);
});

// Rule-based fallback commentary
function generateCommentary(outcome) {

    const overs = Math.floor(match.balls / 6);
    const ballsInOver = match.balls % 6;

    const score = `${match.runs}/${match.wickets}`;
    const oversText = `${overs}.${ballsInOver}`;

    const runRate =
        match.balls > 0
            ? ((match.runs * 6) / match.balls).toFixed(2)
            : "0.00";

    let commentary = "";

    if (outcome === "W") {

        if (match.wickets >= 9) {
            commentary =
                "WICKET! The batting team is down to its last wicket!";
        } else if (match.wickets >= 7) {
            commentary =
                "WICKET! The bowling team is putting the batting side under pressure!";
        } else {
            commentary =
                "WICKET! A breakthrough for the bowling side!";
        }

    } else if (outcome === 0) {

        commentary =
            "Dot ball! The bowler keeps things tight!";

    } else if (outcome === 1) {

        commentary =
            "A quick single! The scoreboard keeps moving!";

    } else if (outcome === 2) {

        commentary =
            "Good placement! Two runs collected!";

    } else if (outcome === 3) {

        commentary =
            "Excellent running! Three runs added!";

    } else if (outcome === 4) {

        commentary =
            "FOUR! Beautifully timed boundary!";

    } else if (outcome === 6) {

        commentary =
            "SIX! What a powerful shot!";
    }

    if (match.wickets >= 8 && outcome !== "W") {
        commentary +=
            " The batting team must protect its remaining wickets.";
    } else if (match.wickets >= 5 && outcome !== "W") {
        commentary +=
            " The batting side needs a careful partnership.";
    }

    if (match.runs >= 100 && outcome !== "W") {
        commentary +=
            " The batting side is building a strong total.";
    }

    if (match.balls % 6 === 0) {
        commentary +=
            ` End of over ${overs}! Score: ${score}. Run rate: ${runRate}.`;
    }

    commentary +=
        ` Score: ${score} after ${oversText} overs. Run rate: ${runRate}.`;

    return commentary;
}

// Start a MongoDB match
app.post(
    "/api/matches/:id/start",
    verifyToken,
    verifyAdmin,
    async (req, res) => {

        try {

            const selectedMatch =
                await Match.findById(req.params.id);

            if (!selectedMatch) {
                return res.status(404).json({
                    message: "Match not found"
                });
            }

            if (simulatorRunning) {
                return res.status(400).json({
                    message:
                        "Another match is already running. Stop it first."
                });
            }

            selectedMatch.status = "Live";

            await selectedMatch.save();

            match = {
                id: selectedMatch._id.toString(),
                team1: selectedMatch.team1,
                team2: selectedMatch.team2,
                status: "Live",
                runs: selectedMatch.runs,
                wickets: selectedMatch.wickets,
                balls: selectedMatch.balls,
                feed: []
            };

            // Initialize over tracking
            overStartRuns = match.runs;
            overStartWickets = match.wickets;

            simulatorRunning = true;

            io.emit("matchUpdate", match);

            res.json({
                message: "Match started successfully!",
                match
            });

            console.log(
                `${match.team1} vs ${match.team2} started`
            );

        } catch (error) {

            console.error(
                "Start match error:",
                error.message
            );

            res.status(500).json({
                message: "Failed to start match"
            });
        }
    }
);

// Stop the current match
app.post(
    "/api/matches/:id/stop",
    verifyToken,
    verifyAdmin,
    async (req, res) => {

        try {

            if (match.id !== req.params.id) {
                return res.status(404).json({
                    message:
                        "This is not the current live match"
                });
            }

            simulatorRunning = false;

            const selectedMatch =
                await Match.findById(match.id);

            if (selectedMatch) {

                selectedMatch.status = "Completed";
                selectedMatch.runs = match.runs;
                selectedMatch.wickets = match.wickets;
                selectedMatch.balls = match.balls;

                await selectedMatch.save();
            }

            match.status = "Completed";

            io.emit("matchUpdate", match);

            res.json({
                message: "Match completed successfully!",
                match
            });

            console.log(
                `${match.team1} vs ${match.team2} completed`
            );

        } catch (error) {

            console.error(
                "Stop match error:",
                error.message
            );

            res.status(500).json({
                message: "Failed to stop match"
            });
        }
    }
);

// Generate one ball with AI commentary
async function simulateBall() {

    // Prevent overlapping simulator calls
    if (!simulatorRunning || simulatorBusy) {
        return;
    }

    simulatorBusy = true;

    try {

        // Check match completion
        if (match.wickets >= 10 || match.balls >= 120) {

            simulatorRunning = false;
            match.status = "Completed";

            try {

                await Match.findByIdAndUpdate(match.id, {
                    status: "Completed",
                    runs: match.runs,
                    wickets: match.wickets,
                    balls: match.balls
                });

                io.emit("matchUpdate", match);

                console.log("Match completed");

            } catch (error) {

                console.error(
                    "Match completion error:",
                    error.message
                );
            }

            return;
        }

        // Possible ball outcomes
        const outcomes = [0, 1, 1, 2, 3, 4, 6, "W"];

        const outcome =
            outcomes[
                Math.floor(Math.random() * outcomes.length)
            ];

        // Update ball count
        match.balls++;

        // Update score
        if (outcome === "W") {
            match.wickets++;
        } else {
            match.runs += outcome;
        }

        // Calculate overs
        const overs = Math.floor(match.balls / 6);
        const ballsInOver = match.balls % 6;

        // Calculate run rate
        const runRate =
            match.balls > 0
                ? ((match.runs * 6) / match.balls).toFixed(2)
                : "0.00";

        // Generate AI commentary
        let description;

        try {

            description = await generateAICommentary({
                team1: match.team1,
                team2: match.team2,
                runs: match.runs,
                wickets: match.wickets,
                overs: `${overs}.${ballsInOver}`,
                runRate,
                outcome
            });

            // Use fallback if AI returns empty text
            if (!description || !description.trim()) {
                description = generateCommentary(outcome);
            }

            console.log("AI commentary generated");

        } catch (error) {

            console.error(
                "AI commentary failed:",
                error.message
            );

            description = generateCommentary(outcome);
        }

        // Ball details
        const ball = {
            seq: match.balls,

            over: Math.floor((match.balls - 1) / 6),

            ball: ((match.balls - 1) % 6) + 1,

            runs: match.runs,

            wickets: match.wickets,

            outcome,

            description,

            team1: match.team1,

            team2: match.team2,

            timestamp: new Date()
        };

        // Add ball to feed
        match.feed.unshift(ball);

        // Keep latest 20 balls
        match.feed = match.feed.slice(0, 20);

        // Update MongoDB score
        try {

            await Match.findByIdAndUpdate(match.id, {
                runs: match.runs,
                wickets: match.wickets,
                balls: match.balls,
                status: match.status
            });

        } catch (error) {

            console.error(
                "Score update error:",
                error.message
            );
        }

        // =====================================
        // AUTOMATIC PREDICTION SCORING
        // =====================================
        if (match.balls % 6 === 0) {

            const overNumber =
                Math.floor(match.balls / 6);

            // Calculate runs and wickets in this over
            const actualRuns =
                match.runs - overStartRuns;

            const actualWickets =
                match.wickets - overStartWickets;

            try {

                const predictions =
                    await Prediction.find({
                        matchId: match.id,
                        overNumber: overNumber,
                        scored: false
                    });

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

                console.log(
                    `Over ${overNumber} completed. ` +
                    `Actual runs: ${actualRuns}, ` +
                    `wickets: ${actualWickets}. ` +
                    `Predictions scored: ${predictions.length}`
                );

                // Store score for the next over
                overStartRuns = match.runs;
                overStartWickets = match.wickets;

            } catch (error) {

                console.error(
                    "Automatic prediction scoring error:",
                    error.message
                );
            }
        }

        // Send ball-by-ball update
        io.emit("ball", ball);

        // Send updated scoreboard and commentary
        io.emit("matchUpdate", match);

        console.log(
            `${match.team1} vs ${match.team2}: ${description}`
        );

    } finally {

        simulatorBusy = false;
    }
}

// Socket connection
io.on("connection", (socket) => {

    console.log("Fan connected");

    // Send current scoreboard
    socket.emit("matchUpdate", match);

    // Replay missed balls after reconnect
    socket.on("replayRequest", (lastSeq) => {

        const lastReceived =
            Number(lastSeq) || 0;

        const missedBalls = match.feed
            .filter((ball) => ball.seq > lastReceived)
            .sort((a, b) => a.seq - b.seq);

        const oldestSeq =
            match.feed.length > 0
                ? Math.min(
                    ...match.feed.map((ball) => ball.seq)
                )
                : match.balls + 1;

        const replayData = {
            balls: missedBalls,
            currentSeq: match.balls,
            oldestSeq,
            complete: lastReceived >= oldestSeq - 1
        };

        socket.emit("replay", replayData);

        console.log(
            `Replay requested after ball ${lastReceived}`
        );

        console.log(
            `${missedBalls.length} missed balls sent`
        );
    });

    socket.on("disconnect", () => {
        console.log("Fan disconnected");
    });
});

// Simulator runs every 3 seconds
setInterval(simulateBall, 3000);

// Start server only after MongoDB connects
async function startServer() {

    try {

        if (!process.env.MONGO_URI) {
            throw new Error(
                "MONGO_URI is missing from .env"
            );
        }

        if (!process.env.OPENAI_API_KEY) {
            throw new Error(
                "OPENAI_API_KEY is missing from .env"
            );
        }

        await mongoose.connect(
            process.env.MONGO_URI,
            {
                serverSelectionTimeoutMS: 15000
            }
        );

        console.log(
            "MongoDB connected successfully"
        );

        const PORT =
            process.env.PORT || 5000;

        server.listen(PORT, () => {

            console.log(
                `Server running on http://localhost:${PORT}`
            );
        });

    } catch (error) {

        console.error(
            "Server startup failed:"
        );

        console.error(error.message);

        process.exit(1);
    }
}

startServer();
