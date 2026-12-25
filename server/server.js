
require("dotenv").config();

const mongoose = require("mongoose");
const express = require("express");
const cors = require("cors");
const http = require("http");
const jwt = require("jsonwebtoken");
const OpenAI = require("openai");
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
const User = require("./models/User");

// Authentication middleware
const { verifyToken, verifyAdmin } = require("./middleware/auth");

// Rule-based commentary function
const generateAICommentary = require("./aiCommentary");

// OpenAI client for chat moderation
const openai = process.env.OPENAI_API_KEY
    ? new OpenAI({
          apiKey: process.env.OPENAI_API_KEY
      })
    : null;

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
        origin: "*"
    }
});

// =====================================
// OPTIONAL SOCKET AUTHENTICATION
// =====================================

io.use((socket, next) => {
    const token = socket.handshake.auth?.token;

    if (!token) {
        socket.user = null;
        return next();
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        socket.user = {
            userId: String(decoded.userId),
            role: decoded.role
        };

        next();
    } catch (error) {
        socket.user = null;
        next();
    }
});

// =====================================
// FAN CHAT RATE LIMITING
// =====================================

const chatRateLimits = new Map();

const CHAT_MESSAGE_LIMIT = 5;
const CHAT_WINDOW_MS = 10000;
const CHAT_MAX_LENGTH = 300;

function checkChatRateLimit(userId) {
    const now = Date.now();

    let timestamps = chatRateLimits.get(userId) || [];

    timestamps = timestamps.filter(
        (timestamp) => now - timestamp < CHAT_WINDOW_MS
    );

    if (timestamps.length >= CHAT_MESSAGE_LIMIT) {
        chatRateLimits.set(userId, timestamps);
        return false;
    }

    timestamps.push(now);
    chatRateLimits.set(userId, timestamps);

    return true;
}

// =====================================
// AI CHAT MODERATION
// =====================================

async function moderateChatMessage(message) {
    if (!openai) {
        throw new Error("OpenAI moderation is not configured");
    }

    const moderationResponse = await openai.moderations.create({
        model: "omni-moderation-latest",
        input: message
    });

    const moderationResult = moderationResponse.results?.[0];

    if (!moderationResult) {
        throw new Error("Moderation response was empty");
    }

    return moderationResult.flagged === true;
}

// =====================================
// CURRENT LIVE MATCH
// =====================================

let match = {
    id: null,
    team1: "",
    team2: "",
    status: "Upcoming",

    innings: 1,
    firstInningsScore: null,
    target: null,

    battingTeam: "",
    bowlingTeam: "",

    runs: 0,
    wickets: 0,
    balls: 0,

    feed: []
};

// Simulator state
let simulatorRunning = false;
let simulatorBusy = false;

// Two-innings match state
let innings = 1;
let firstInningsScore = null;
let target = null;

let battingTeam = "";
let bowlingTeam = "";

// Track score at beginning of each over
let overStartRuns = 0;
let overStartWickets = 0;

// =====================================
// HEALTH API
// =====================================

app.get("/api/health", (req, res) => {
    res.json({
        status: "ok"
    });
});

// =====================================
// GET CURRENT LIVE MATCH
// =====================================

app.get("/api/matches", (req, res) => {
    res.json(match);
});

// =====================================
// RULE-BASED FALLBACK COMMENTARY
// =====================================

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
            commentary = "WICKET! A breakthrough for the bowling side!";
        }
    } else if (outcome === 0) {
        commentary = "Dot ball! The bowler keeps things tight!";
    } else if (outcome === 1) {
        commentary = "A quick single! The scoreboard keeps moving!";
    } else if (outcome === 2) {
        commentary = "Good placement! Two runs collected!";
    } else if (outcome === 3) {
        commentary = "Excellent running! Three runs added!";
    } else if (outcome === 4) {
        commentary = "FOUR! Beautifully timed boundary!";
    } else if (outcome === 6) {
        commentary = "SIX! What a powerful shot!";
    }

    if (match.wickets >= 8 && outcome !== "W") {
        commentary +=
            " The batting team must protect its remaining wickets.";
    } else if (match.wickets >= 5 && outcome !== "W") {
        commentary +=
            " The batting side needs a careful partnership.";
    }

    if (match.runs >= 100 && outcome !== "W") {
        commentary += " The batting side is building a strong total.";
    }

    if (match.balls % 6 === 0) {
        commentary +=
            ` End of over ${overs}! Score: ${score}. Run rate: ${runRate}.`;
    }

    commentary +=
        ` Score: ${score} after ${oversText} overs. Run rate: ${runRate}.`;

    return commentary;
}

// =====================================
// START A MONGODB MATCH
// =====================================

app.post(
    "/api/matches/:id/start",
    verifyToken,
    verifyAdmin,
    async (req, res) => {
        try {
            const selectedMatch = await Match.findById(req.params.id);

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

            // Reset match for a fresh simulation
            selectedMatch.status = "Live";
            selectedMatch.innings = 1;
            selectedMatch.firstInningsScore = null;
            selectedMatch.runs = 0;
            selectedMatch.wickets = 0;
            selectedMatch.balls = 0;

            await selectedMatch.save();

            // Initialize current match
            match = {
                id: selectedMatch._id.toString(),

                team1: selectedMatch.team1,
                team2: selectedMatch.team2,

                status: "Live",

                innings: 1,
                firstInningsScore: null,
                target: null,

                battingTeam: selectedMatch.team1,
                bowlingTeam: selectedMatch.team2,

                runs: 0,
                wickets: 0,
                balls: 0,

                feed: []
            };

            innings = 1;
            firstInningsScore = null;
            target = null;

            battingTeam = match.team1;
            bowlingTeam = match.team2;

            overStartRuns = 0;
            overStartWickets = 0;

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
            console.error("Start match error:", error.message);

            res.status(500).json({
                message: "Failed to start match"
            });
        }
    }
);

// =====================================
// STOP THE CURRENT MATCH
// =====================================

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

            const selectedMatch = await Match.findById(match.id);

            if (selectedMatch) {
                selectedMatch.status = "Completed";

                selectedMatch.innings = match.innings;
                selectedMatch.firstInningsScore =
                    match.firstInningsScore;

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
            console.error("Stop match error:", error.message);

            res.status(500).json({
                message: "Failed to stop match"
            });
        }
    }
);

// =====================================
// COMPLETE MATCH
// =====================================

async function completeMatch() {
    simulatorRunning = false;

    match.status = "Completed";

    await Match.findByIdAndUpdate(match.id, {
        status: "Completed",

        innings: match.innings,
        firstInningsScore: match.firstInningsScore,

        runs: match.runs,
        wickets: match.wickets,
        balls: match.balls
    });

    io.emit("matchUpdate", match);

    if (match.innings === 2 && target !== null) {
        if (match.runs >= target) {
            console.log(
                `${match.battingTeam} has reached the target!`
            );
        } else {
            console.log(
                `${match.bowlingTeam} wins the match!`
            );
        }
    } else {
        console.log("Match completed");
    }
}

// =====================================
// SWITCH TO SECOND INNINGS
// =====================================

async function startSecondInnings() {
    firstInningsScore = match.runs;

    target = firstInningsScore + 1;

    innings = 2;

    battingTeam = match.team2;
    bowlingTeam = match.team1;

    match.innings = 2;

    match.firstInningsScore = firstInningsScore;
    match.target = target;

    match.battingTeam = battingTeam;
    match.bowlingTeam = bowlingTeam;

    match.runs = 0;
    match.wickets = 0;
    match.balls = 0;

    overStartRuns = 0;
    overStartWickets = 0;

    await Match.findByIdAndUpdate(match.id, {
        status: "Live",

        innings: 2,
        firstInningsScore,

        runs: 0,
        wickets: 0,
        balls: 0
    });

    io.emit("matchUpdate", match);

    console.log(
        `Second innings started. ` +
        `${battingTeam} batting, ${bowlingTeam} bowling. ` +
        `Target: ${target}`
    );
}

// =====================================
// GENERATE ONE BALL WITH COMMENTARY
// =====================================

async function simulateBall() {
    if (!simulatorRunning || simulatorBusy) {
        return;
    }

    simulatorBusy = true;

    try {
        // =====================================
        // FIRST INNINGS COMPLETION
        // =====================================

        if (
            innings === 1 &&
            (match.wickets >= 10 || match.balls >= 120)
        ) {
            console.log(
                `First innings completed. ` +
                `${match.team1} scored ${match.runs}/${match.wickets}`
            );

            await startSecondInnings();

            return;
        }

        // =====================================
        // SECOND INNINGS COMPLETION
        // =====================================

        if (innings === 2) {
            const targetReached =
                target !== null && match.runs >= target;

            const inningsFinished =
                match.wickets >= 10 || match.balls >= 120;

            if (targetReached || inningsFinished) {
                await completeMatch();
                return;
            }
        }

        // =====================================
        // POSSIBLE BALL OUTCOMES
        // =====================================

        const outcomes = [0, 1, 1, 2, 3, 4, 6, "W"];

        const outcome = outcomes[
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

        // =====================================
        // GENERATE COMMENTARY
        // =====================================

        let description;

        try {
            description = await generateAICommentary({
                team1: match.team1,
                team2: match.team2,

                innings: match.innings,

                battingTeam: match.battingTeam,
                bowlingTeam: match.bowlingTeam,

                runs: match.runs,
                wickets: match.wickets,

                overs: `${overs}.${ballsInOver}`,
                runRate,

                outcome
            });

            if (!description || !description.trim()) {
                description = generateCommentary(outcome);
            }

            console.log("Commentary generated");
        } catch (error) {
            console.error(
                "Commentary failed:",
                error.message
            );

            description = generateCommentary(outcome);
        }

        // =====================================
        // BALL DETAILS
        // =====================================

        const ball = {
            seq: match.balls,

            innings: match.innings,

            over: Math.floor((match.balls - 1) / 6),
            ball: ((match.balls - 1) % 6) + 1,

            runs: match.runs,
            wickets: match.wickets,

            outcome,
            description,

            team1: match.team1,
            team2: match.team2,

            battingTeam: match.battingTeam,
            bowlingTeam: match.bowlingTeam,

            timestamp: new Date()
        };

        // Add ball to feed
        match.feed.unshift(ball);

        // Keep latest 20 balls
        match.feed = match.feed.slice(0, 20);

        // =====================================
        // UPDATE MONGODB SCORE
        // =====================================

        try {
            await Match.findByIdAndUpdate(match.id, {
                status: match.status,

                innings: match.innings,
                firstInningsScore: match.firstInningsScore,

                runs: match.runs,
                wickets: match.wickets,
                balls: match.balls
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
            const overNumber = Math.floor(match.balls / 6);

            const actualRuns =
                match.runs - overStartRuns;

            const actualWickets =
                match.wickets - overStartWickets;

            try {
                const predictions = await Prediction.find({
                    matchId: match.id,
                    overNumber: overNumber,
                    scored: false
                });

                for (const prediction of predictions) {
                    let points = 0;

                    if (
                        prediction.predictedRuns === actualRuns &&
                        prediction.predictedWickets === actualWickets
                    ) {
                        points = 10;
                    } else if (
                        prediction.predictedRuns === actualRuns
                    ) {
                        points = 5;
                    } else if (
                        prediction.predictedWickets === actualWickets
                    ) {
                        points = 3;
                    }

                    prediction.points = points;
                    prediction.scored = true;

                    await prediction.save();
                }

                console.log(
                    `Innings ${match.innings}, ` +
                    `Over ${overNumber} completed. ` +
                    `Actual runs: ${actualRuns}, ` +
                    `wickets: ${actualWickets}. ` +
                    `Predictions scored: ${predictions.length}`
                );

                overStartRuns = match.runs;
                overStartWickets = match.wickets;
            } catch (error) {
                console.error(
                    "Automatic prediction scoring error:",
                    error.message
                );
            }
        }

        // =====================================
        // SEND BALL-BY-BALL UPDATE
        // =====================================

        io.emit("ball", ball);

        // Send updated scoreboard
        io.emit("matchUpdate", match);

        console.log(
            `Innings ${match.innings}: ` +
            `${match.battingTeam} batting, ` +
            `${match.bowlingTeam} bowling. ` +
            `${match.runs}/${match.wickets} - ${description}`
        );
    } catch (error) {
        console.error(
            "Simulation error:",
            error.message
        );
    } finally {
        simulatorBusy = false;
    }
}

// =====================================
// SOCKET CONNECTION
// =====================================

io.on("connection", (socket) => {
    console.log("Fan connected");

    socket.emit("matchUpdate", match);

    // =====================================
    // REPLAY MISSED BALLS
    // =====================================

    socket.on("replayRequest", (lastSeq) => {
        const lastReceived = Number(lastSeq) || 0;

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

    // =====================================
    // FAN CHAT MESSAGE
    // =====================================

    socket.on("chatMessage", async (rawMessage, callback) => {
        const reply = (response) => {
            if (typeof callback === "function") {
                callback(response);
            }
        };

        try {
            if (!socket.user || !socket.user.userId) {
                return reply({
                    ok: false,
                    message:
                        "Please log in to send chat messages."
                });
            }

            if (typeof rawMessage !== "string") {
                return reply({
                    ok: false,
                    message: "Invalid message."
                });
            }

            const message = rawMessage.trim();

            if (!message) {
                return reply({
                    ok: false,
                    message: "Message cannot be empty."
                });
            }

            if (message.length > CHAT_MAX_LENGTH) {
                return reply({
                    ok: false,
                    message:
                        `Message must be ${CHAT_MAX_LENGTH} characters or less.`
                });
            }

            const allowed = checkChatRateLimit(
                socket.user.userId
            );

            if (!allowed) {
                return reply({
                    ok: false,
                    message:
                        "You're sending messages too quickly. Please wait a few seconds."
                });
            }

            const user = await User.findById(
                socket.user.userId
            ).select("name role");

            if (!user) {
                return reply({
                    ok: false,
                    message:
                        "User account not found. Please log in again."
                });
            }

            if (
                user.role !== "Fan" &&
                user.role !== "Admin"
            ) {
                return reply({
                    ok: false,
                    message:
                        "You are not allowed to send chat messages."
                });
            }

            let flagged;

            try {
                flagged = await moderateChatMessage(message);
            } catch (error) {
                console.error(
                    "Chat moderation error:",
                    error.message
                );

                return reply({
                    ok: false,
                    message:
                        "Chat moderation is temporarily unavailable. Please try again later."
                });
            }

            if (flagged) {
                return reply({
                    ok: false,
                    message:
                        "Your message was not sent because it did not pass chat moderation."
                });
            }

            const chatMessage = {
                id: new mongoose.Types.ObjectId().toString(),

                name: user.name,
                message,

                timestamp: new Date().toISOString()
            };

            io.emit("chatMessage", chatMessage);

            reply({
                ok: true,
                message: "Message sent successfully."
            });

            console.log(
                `Chat message sent by ${user.name}`
            );
        } catch (error) {
            console.error(
                "Chat message error:",
                error.message
            );

            reply({
                ok: false,
                message:
                    "Unable to send message. Please try again."
            });
        }
    });

    // =====================================
    // DISCONNECT
    // =====================================

    socket.on("disconnect", () => {
        console.log("Fan disconnected");
    });
});

// =====================================
// SIMULATOR RUNS EVERY 3 SECONDS
// =====================================

setInterval(simulateBall, 3000);

// =====================================
// START SERVER ONLY AFTER MONGODB CONNECTS
// =====================================

async function startServer() {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error(
                "MONGO_URI is missing from environment variables"
            );
        }

        await mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: 15000
        });

        console.log(
            "MongoDB connected successfully"
        );

        const PORT = process.env.PORT || 5000;

        server.listen(PORT, () => {
            console.log(
                `Server running on port ${PORT}`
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
