
import { useState, useEffect, useRef } from "react";
import { io } from "socket.io-client";
import "./App.css";

const API_URL = "https://krikbuzz-live-johh.onrender.com";

function getBallClass(outcome) {
  if (outcome === "W") return "ball wicket";
  if (outcome === 4) return "ball boundary";
  if (outcome === 6) return "ball six";
  if (outcome === 0) return "ball dot";
  return "ball";
}

function App() {
  const [activeTab, setActiveTab] = useState("Live");
  const [serverStatus, setServerStatus] = useState("Checking...");

  // Authentication
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [loggedInUser, setLoggedInUser] = useState(null);
  const [token, setToken] = useState("");

  // Live match
  const [match, setMatch] = useState({
    id: null,
    team1: "",
    team2: "",
    status: "Upcoming",
    runs: 0,
    wickets: 0,
    balls: 0,
    innings: 1,
    firstInningsScore: null,
    battingTeam: "",
    bowlingTeam: "",
    feed: []
  });

  const lastSeq = useRef(0);
  const lastInnings = useRef(1);
  const chatSocketRef = useRef(null);

  // Fan Chat
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatMessageStatus, setChatMessageStatus] = useState("");
  const [chatSending, setChatSending] = useState(false);

  // Match Management
  const [managedMatches, setManagedMatches] = useState([]);
  const [team1, setTeam1] = useState("");
  const [team2, setTeam2] = useState("");
  const [matchStatus, setMatchStatus] = useState("Upcoming");
  const [matchMessage, setMatchMessage] = useState("");

  // Admin User Management
  const [managedUsers, setManagedUsers] = useState([]);
  const [usersMessage, setUsersMessage] = useState("");
  const [usersLoading, setUsersLoading] = useState(false);

  // Predictions
  const [predictedRuns, setPredictedRuns] = useState("6");
  const [predictedWickets, setPredictedWickets] = useState("0");
  const [myPredictions, setMyPredictions] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [predictionMessage, setPredictionMessage] = useState("");
  const [predictionLoading, setPredictionLoading] = useState(false);

  // Ask the Match (rule-based match statistics Q&A)
  const [askQuestion, setAskQuestion] = useState("");
  const [askAnswer, setAskAnswer] = useState("");

  const activeMatchId = match.id || match._id || null;

  // Signup and Login
  async function handleAuthSubmit(event) {
    event.preventDefault();
    setAuthMessage("");
    setAuthLoading(true);

    const endpoint =
      authMode === "signup"
        ? `${API_URL}/api/auth/signup`
        : `${API_URL}/api/auth/login`;

    const body =
      authMode === "signup"
        ? {
            name: authName,
            email: authEmail,
            password: authPassword
          }
        : {
            email: authEmail,
            password: authPassword
          };

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

      const data = await response.json();

      if (!response.ok) {
        setAuthMessage(data.message || "Something went wrong");
        return;
      }

      if (authMode === "signup") {
        setAuthMessage("Signup successful! Please login.");
        setAuthMode("login");
        setAuthName("");
        setAuthPassword("");
      } else {
        setToken(data.token);

        setLoggedInUser({
          name: data.name,
          role: data.role
        });

        setShowAuth(false);
        setAuthMessage("");
        setAuthName("");
        setAuthEmail("");
        setAuthPassword("");
        setActiveTab("Live");
      }
    } catch (error) {
      setAuthMessage("Cannot connect to the backend");
    } finally {
      setAuthLoading(false);
    }
  }

  // Logout
  function handleLogout() {
    setLoggedInUser(null);
    setToken("");
    setAuthMessage("");
    setMatchMessage("");
    setPredictionMessage("");
    setChatMessageStatus("");
    setChatInput("");
    setManagedMatches([]);
    setManagedUsers([]);
    setUsersMessage("");
    setMyPredictions([]);
    setLeaderboard([]);
    setActiveTab("Live");
  }

  // Send Fan Chat message
  function handleSendChatMessage(event) {
    event.preventDefault();

    if (!loggedInUser || !token) {
      setChatMessageStatus("Please login to chat.");
      return;
    }

    const message = chatInput.trim();

    if (!message) {
      setChatMessageStatus("Please enter a message.");
      return;
    }

    if (message.length > 300) {
      setChatMessageStatus(
        "Message must be 300 characters or less."
      );
      return;
    }

    const socket = chatSocketRef.current;

    if (!socket || !socket.connected) {
      setChatMessageStatus("Chat connection is unavailable.");
      return;
    }

    setChatSending(true);
    setChatMessageStatus("");

    socket.emit("chatMessage", message, (response) => {
      setChatSending(false);

      if (response?.ok) {
        setChatInput("");
        setChatMessageStatus("Message sent!");
      } else {
        setChatMessageStatus(
          response?.message || "Unable to send message."
        );
      }
    });
  }

  // Fetch matches from MongoDB
  async function fetchManagedMatches() {
    try {
      const response = await fetch(
        `${API_URL}/api/matches/manage`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (response.ok) {
        if (Array.isArray(data)) {
          setManagedMatches(data);
        } else if (Array.isArray(data.matches)) {
          setManagedMatches(data.matches);
        } else {
          setManagedMatches([]);
        }

        setMatchMessage("");
      } else {
        setMatchMessage(data.message || "Failed to fetch matches");
      }
    } catch (error) {
      setMatchMessage("Cannot connect to backend");
    }
  }

  // Fetch registered users for Admin User Management
  async function fetchManagedUsers() {
    if (!token || loggedInUser?.role !== "Admin") return;

    setUsersLoading(true);
    setUsersMessage("");

    try {
      const response = await fetch(`${API_URL}/api/auth/users`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (response.ok) {
        setManagedUsers(Array.isArray(data.users) ? data.users : []);
        setUsersMessage(`Registered users: ${data.totalUsers ?? data.users?.length ?? 0}`);
      } else {
        setUsersMessage(data.message || "Failed to fetch users.");
      }
    } catch (error) {
      setUsersMessage("Cannot connect to backend while fetching users.");
    } finally {
      setUsersLoading(false);
    }
  }

  // Create a new match
  async function handleCreateMatch(event) {
    event.preventDefault();
    setMatchMessage("");

    try {
      const response = await fetch(
        `${API_URL}/api/matches/manage`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            team1,
            team2,
            status: matchStatus
          })
        }
      );

      const data = await response.json();

      if (response.ok) {
        setMatchMessage(data.message || "Match created successfully!");
        setTeam1("");
        setTeam2("");
        setMatchStatus("Upcoming");
        await fetchManagedMatches();
      } else {
        setMatchMessage(data.message || "Failed to create match");
      }
    } catch (error) {
      setMatchMessage("Cannot connect to backend");
    }
  }

  // Start a match
  async function handleStartMatch(id) {
    setMatchMessage("");

    try {
      const response = await fetch(
        `${API_URL}/api/matches/${id}/start`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (response.ok) {
        setMatch({
          ...data.match,
          id: data.match.id || data.match._id,
          feed: data.match.feed || []
        });

        setMatchMessage(data.message || "Match started!");
        lastInnings.current = data.match.innings || 1;
        lastSeq.current = data.match.balls || 0;

        await fetchManagedMatches();
      } else {
        setMatchMessage(data.message || "Could not start match");
      }
    } catch (error) {
      setMatchMessage("Cannot connect to backend");
    }
  }

  // Stop a match
  async function handleStopMatch(id) {
    setMatchMessage("");

    try {
      const response = await fetch(
        `${API_URL}/api/matches/${id}/stop`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (response.ok) {
        setMatch({
          ...data.match,
          id: data.match.id || data.match._id,
          feed: match.feed
        });

        setMatchMessage(data.message || "Match completed!");
        await fetchManagedMatches();
      } else {
        setMatchMessage(data.message || "Could not stop match");
      }
    } catch (error) {
      setMatchMessage("Cannot connect to backend");
    }
  }

  // Delete a match
  async function handleDeleteMatch(id) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this match?"
    );

    if (!confirmed) return;

    try {
      const response = await fetch(
        `${API_URL}/api/matches/manage/${id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (response.ok) {
        setMatchMessage(data.message || "Match deleted successfully!");
        await fetchManagedMatches();
      } else {
        setMatchMessage(data.message || "Failed to delete match");
      }
    } catch (error) {
      setMatchMessage("Cannot connect to backend");
    }
  }

  // Fetch personal predictions
  async function fetchMyPredictions() {
    if (!token || !activeMatchId) return;

    try {
      const response = await fetch(
        `${API_URL}/api/predictions/${activeMatchId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (response.ok) {
        setMyPredictions(
          Array.isArray(data) ? data : data.predictions || []
        );
      }
    } catch (error) {
      console.error("Could not fetch predictions:", error);
    }
  }

  // Fetch leaderboard
  async function fetchLeaderboard() {
    if (!token || !activeMatchId) return;

    try {
      const response = await fetch(
        `${API_URL}/api/predictions/leaderboard/${activeMatchId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (response.ok) {
        setLeaderboard(
          Array.isArray(data) ? data : data.leaderboard || []
        );
      }
    } catch (error) {
      console.error("Could not fetch leaderboard:", error);
    }
  }

  async function fetchPredictionData() {
    await Promise.all([
      fetchMyPredictions(),
      fetchLeaderboard()
    ]);
  }

  // Submit next-over prediction
  async function handleSubmitPrediction(event) {
    event.preventDefault();

    if (!loggedInUser || !token) {
      setPredictionMessage("Please login to submit a prediction.");
      return;
    }

    if (!activeMatchId) {
      setPredictionMessage("No active match selected.");
      return;
    }

    const runs = Number(predictedRuns);
    const wickets = Number(predictedWickets);

    if (
      !Number.isInteger(runs) ||
      runs < 0 ||
      runs > 36 ||
      !Number.isInteger(wickets) ||
      wickets < 0 ||
      wickets > 10
    ) {
      setPredictionMessage(
        "Runs must be 0–36 and wickets must be 0–10."
      );
      return;
    }

    setPredictionLoading(true);
    setPredictionMessage("");

    try {
      const response = await fetch(
        `${API_URL}/api/predictions/${activeMatchId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            predictedRuns: runs,
            predictedWickets: wickets
          })
        }
      );

      const data = await response.json();

      if (response.ok) {
        setPredictionMessage(
          data.message || "Prediction submitted successfully!"
        );

        await fetchPredictionData();
      } else {
        setPredictionMessage(
          data.message || "Prediction submission failed."
        );
      }
    } catch (error) {
      setPredictionMessage("Cannot connect to prediction API.");
    } finally {
      setPredictionLoading(false);
    }
  }

  // Load Admin matches
  useEffect(() => {
    if (loggedInUser?.role === "Admin" && token) {
      fetchManagedMatches();
      fetchManagedUsers();
    }
  }, [loggedInUser, token]);

  // Load prediction data
  useEffect(() => {
    if (token && activeMatchId) {
      fetchPredictionData();
    } else {
      setMyPredictions([]);
      setLeaderboard([]);
    }
  }, [token, activeMatchId]);

  // Live match and chat Socket.IO connection
  useEffect(() => {
    fetch(`${API_URL}/api/health`)
      .then((response) => response.json())
      .then((data) => setServerStatus(data.status))
      .catch(() => setServerStatus("offline"));

    const socket = io(API_URL, {
      auth: {
        token: token || ""
      }
    });

    chatSocketRef.current = socket;

    socket.on("connect", () => {
      console.log("Connected to live match");
      socket.emit("replayRequest", lastSeq.current);
    });

    // Receive scoreboard updates
    socket.on("matchUpdate", (data) => {
      const incomingInnings = data.innings || 1;
      if (incomingInnings !== lastInnings.current) {
        lastInnings.current = incomingInnings;
        lastSeq.current = data.balls || 0;
      }

      setMatch((previous) => {
        if (data.id !== previous.id) {
          return {
            ...data,
            id: data.id || data._id,
            feed: data.feed || []
          };
        }

        const combinedFeed = [
          ...(data.feed || []),
          ...previous.feed
        ];

        const uniqueFeed = Array.from(
          new Map(
            combinedFeed.map((ball) => [`${ball.innings || 1}-${ball.seq}`, ball])
          ).values()
        );

        uniqueFeed.sort((a, b) => (b.innings || 1) - (a.innings || 1) || b.seq - a.seq);

        return {
          ...previous,
          ...data,
          id: data.id || data._id || previous.id,
          feed: uniqueFeed.slice(0, 20)
        };
      });

      lastSeq.current = Math.max(
        lastSeq.current,
        data.balls || 0
      );
    });

    // Receive replay data
    socket.on("replay", (data) => {
      console.log("Replay received:", data.balls.length);

      setMatch((previous) => {
        const combinedFeed = [
          ...previous.feed,
          ...data.balls
        ];

        const uniqueFeed = Array.from(
          new Map(
            combinedFeed.map((ball) => [`${ball.innings || 1}-${ball.seq}`, ball])
          ).values()
        );

        uniqueFeed.sort((a, b) => (b.innings || 1) - (a.innings || 1) || b.seq - a.seq);

        return {
          ...previous,
          feed: uniqueFeed.slice(0, 20)
        };
      });

      if (data.balls.length > 0) {
        const highestSeq = Math.max(
          ...data.balls.map((ball) => ball.seq)
        );

        const replayInnings = data.balls[data.balls.length - 1].innings || lastInnings.current;
        if (replayInnings === lastInnings.current) {
          lastSeq.current = Math.max(lastSeq.current, highestSeq);
        }
      }

      if (!data.complete) {
        console.log(
          "Some older balls are no longer available in replay."
        );
      }
    });

    // Receive each new ball
    socket.on("ball", (ball) => {
      const ballInnings = ball.innings || 1;
      if (ballInnings !== lastInnings.current) {
        lastInnings.current = ballInnings;
        lastSeq.current = 0;
      }
      if (ball.seq <= lastSeq.current) return;

      lastSeq.current = ball.seq;

      setMatch((previous) => {
        const combinedFeed = [
          ball,
          ...previous.feed
        ];

        const uniqueFeed = Array.from(
          new Map(
            combinedFeed.map((item) => [`${item.innings || 1}-${item.seq}`, item])
          ).values()
        );

        uniqueFeed.sort((a, b) => (b.innings || 1) - (a.innings || 1) || b.seq - a.seq);

        return {
          ...previous,
          runs: ball.runs,
          wickets: ball.wickets,
          balls: ball.seq,
          innings: ball.innings || previous.innings || 1,
          battingTeam: ball.battingTeam || previous.battingTeam,
          bowlingTeam: ball.bowlingTeam || previous.bowlingTeam,
          feed: uniqueFeed.slice(0, 20)
        };
      });
    });

    // Receive moderated chat messages
    socket.on("chatMessage", (message) => {
      setChatMessages((previous) => {
        if (previous.some((item) => item.id === message.id)) {
          return previous;
        }

        return [...previous, message].slice(-100);
      });
    });

    socket.on("disconnect", () => {
      console.log("Disconnected from live match");
    });

    return () => {
      socket.disconnect();

      if (chatSocketRef.current === socket) {
        chatSocketRef.current = null;
      }
    };
  }, [token]);

  // Calculate overs
  const overs = Math.floor(match.balls / 6);
  const ballsInOver = match.balls % 6;

  // Target is based on the first innings score
const firstInningsScore = match.firstInningsScore;

const target =
  firstInningsScore != null
    ? Number(firstInningsScore) + 1
    : null;

const currentBattingTeam =
  match.battingTeam || (match.innings === 2 ? match.team2 : match.team1);
const currentBowlingTeam =
  match.bowlingTeam || (match.innings === 2 ? match.team1 : match.team2);
const targetReached =
  match.status === "Completed" && target !== null && match.runs >= target;

const runsNeeded =
  target !== null
    ? Math.max(0, target - match.runs)
    : 0;

const ballsRemaining = Math.max(0, 120 - match.balls);
  const currentRunRate =
    match.balls > 0
      ? (match.runs / (match.balls / 6)).toFixed(2)
      : "0.00";

  // Answer questions using the match statistics currently available in the app
  function handleAskMatch(event) {
    event.preventDefault();

    const question = askQuestion.trim().toLowerCase();
    if (!question) {
      setAskAnswer("Please type a question about the match.");
      return;
    }

    const latestBall = match.feed.length > 0 ? match.feed[0] : null;
    let answer;

    if (question.includes("top scorer") || question.includes("highest scorer") || question.includes("who scored most")) {
      answer = "Individual batter scores are not tracked in the current match data, so I cannot identify the top scorer yet.";
    } else if (question.includes("run rate") || question.includes("current rate")) {
      answer = `The current run rate is ${currentRunRate} runs per over.`;
    } else if (question.includes("wicket")) {
      answer = `The batting team has lost ${match.wickets} wicket(s).`;
    } else if (question.includes("over")) {
      answer = `The innings is at ${overs}.${ballsInOver} overs (${match.balls} legal ball(s) recorded).`;
    } else if (question.includes("target")) {
  answer =
    target !== null
      ? `The target is ${target} runs.`
      : "The target is not available yet.";
    } else if (
  question.includes("remaining") ||
  question.includes("need") ||
  question.includes("left to win")
) {
  answer =
    target === null
      ? "The target is not available yet."
      : match.runs >= target
      ? `The target of ${target} has been reached.`
      : `The batting team needs ${runsNeeded} more run(s) from ${ballsRemaining} ball(s) to reach the target of ${target}.`;
    } else if (question.includes("latest ball") || question.includes("last ball") || question.includes("what happened")) {
      answer = latestBall
        ? `Latest ball: ${latestBall.over}.${latestBall.ball} — ${latestBall.description}. Score: ${latestBall.runs}/${latestBall.wickets}.`
        : "No ball has been recorded yet. Commentary will appear once the match starts.";
    } else if (question.includes("score") || question.includes("how many run") || question.includes("current run")) {
      answer = `${currentBattingTeam || "The batting team"} is at ${match.runs}/${match.wickets} after ${overs}.${ballsInOver} overs.`;
    } else if (question.includes("team") || question.includes("playing")) {
      answer = match.team1 && match.team2
        ? `The match is ${match.team1} vs ${match.team2}.`
        : "No match teams are selected yet.";
    } else {
      answer = "I can answer about the current score, run rate, wickets, overs, target, runs needed, or latest ball. Try one of those questions.";
    }

    setAskAnswer(answer);
  }

  // Navigation
  const tabs = loggedInUser
  ? ["Home", "Live", "Predictions", "Leaderboard", "Fan Chat"]
  : ["Live", "Predictions", "Leaderboard", "Fan Chat"];

  if (loggedInUser?.role === "Admin") {
    tabs.push("Admin Dashboard");
  }

  return (
    <div className="app">
      {/* Navbar */}
      <header className="navbar">
        <h1 className="logo">🏏 Krikbuzz Live</h1>

        <nav>
          {tabs.map((tab) => (
            <button
              key={tab}
              className={activeTab === tab ? "active" : ""}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </nav>

        {loggedInUser ? (
          <div className="user-section">
            <span>Hi, {loggedInUser.name}</span>

            {loggedInUser.role === "Admin" && (
              <button
                className="login"
                onClick={() => setActiveTab("Admin Dashboard")}
              >
                Admin Dashboard
              </button>
            )}

            <button className="login" onClick={handleLogout}>
              Logout
            </button>
          </div>
        ) : (
          <button
            className="login"
            onClick={() => {
              setAuthMode("login");
              setAuthMessage("");
              setShowAuth(true);
            }}
          >
            Login
          </button>
        )}
      </header>

      {/* Authentication popup */}
      {showAuth && (
        <div className="auth-overlay">
          <div className="auth-modal">
            <button
              className="auth-close"
              onClick={() => setShowAuth(false)}
            >
              ✕
            </button>

            <h2>{authMode === "signup" ? "Fan Signup" : "Login"}</h2>
            <p>Welcome to Krikbuzz Live!</p>

            <form onSubmit={handleAuthSubmit}>
              {authMode === "signup" && (
                <input
                  type="text"
                  placeholder="Enter your name"
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  required
                />
              )}

              <input
                type="email"
                placeholder="Enter your email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                required
              />

              <input
                type="password"
                placeholder="Enter your password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                required
                minLength={6}
              />

              <button
                type="submit"
                className="auth-submit"
                disabled={authLoading}
              >
                {authLoading
                  ? "Please wait..."
                  : authMode === "signup"
                  ? "Create Account"
                  : "Login"}
              </button>
            </form>

            {authMessage && (
              <p className="auth-message">{authMessage}</p>
            )}

            <p className="auth-switch">
              {authMode === "signup"
                ? "Already have an account?"
                : "Don't have an account?"}

              <button
                onClick={() => {
                  setAuthMode(
                    authMode === "signup" ? "login" : "signup"
                  );
                  setAuthMessage("");
                }}
              >
                {authMode === "signup" ? "Login" : "Signup"}
              </button>
            </p>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="container">
        {/* Admin Dashboard */}
        {activeTab === "Home" && loggedInUser ? (
  <section className="panel home-panel">
    <h2>🏏 Welcome to Krikbuzz Live!</h2>

    <p>
      Hello, {loggedInUser.name}! Welcome to your cricket fan home page.
    </p>

    <p>
      Explore live matches, make predictions, check the leaderboard,
      and chat with other cricket fans.
    </p>

    <div className="content-grid">
      <section className="panel">
        <h3>🔴 Live Matches</h3>
        <p>View live scores and ball-by-ball commentary.</p>
        <button onClick={() => setActiveTab("Live")}>
          View Live Matches
        </button>
      </section>

      <section className="panel">
        <h3>🎯 Predictions</h3>
        <p>Predict the next over and earn points.</p>
        <button onClick={() => setActiveTab("Predictions")}>
          Make Predictions
        </button>
      </section>

      <section className="panel">
        <h3>🏆 Leaderboard</h3>
        <p>Check your ranking against other fans.</p>
        <button onClick={() => setActiveTab("Leaderboard")}>
          View Leaderboard
        </button>
      </section>

      <section className="panel">
        <h3>💬 Fan Chat</h3>
        <p>Connect with other cricket fans.</p>
        <button onClick={() => setActiveTab("Fan Chat")}>
          Open Fan Chat
        </button>
      </section>

      {loggedInUser.role === "Admin" && (
        <section className="panel">
          <h3>🛠️ Admin Dashboard</h3>
          <p>Manage matches and view match statistics.</p>
          <button onClick={() => setActiveTab("Admin Dashboard")}>
            Open Admin Dashboard
          </button>
        </section>
      )}
    </div>
  </section>
) : activeTab === "Admin Dashboard" &&
  loggedInUser?.role === "Admin" ? (
          <section className="panel">
            <h2>🛠️ Admin Dashboard</h2>
            <p>Welcome, {loggedInUser.name}!</p>
            <p>Role: {loggedInUser.role}</p>

            <div className="content-grid">
              {/* Match Management */}
              <section className="panel">
                <h3>🏏 Match Management</h3>
                <h4>Create New Match</h4>

                <form onSubmit={handleCreateMatch}>
                  <input
                    type="text"
                    placeholder="Enter Team 1"
                    value={team1}
                    onChange={(e) => setTeam1(e.target.value)}
                    required
                  />

                  <input
                    type="text"
                    placeholder="Enter Team 2"
                    value={team2}
                    onChange={(e) => setTeam2(e.target.value)}
                    required
                  />

                  <select
                    value={matchStatus}
                    onChange={(e) => setMatchStatus(e.target.value)}
                  >
                    <option value="Upcoming">Upcoming</option>
                    <option value="Live">Live</option>
                    <option value="Completed">Completed</option>
                  </select>

                  <button type="submit">Create Match</button>
                </form>

                {matchMessage && (
                  <p className="auth-message">{matchMessage}</p>
                )}

                <hr />

                <h4>Matches Stored in MongoDB</h4>

                <button onClick={fetchManagedMatches}>
                  Refresh Matches
                </button>

                {managedMatches.length === 0 ? (
                  <p>No matches found.</p>
                ) : (
                  managedMatches.map((item) => (
                    <div className="panel" key={item._id}>
                      <h4>
                        {item.team1} vs {item.team2}
                      </h4>

                      <p>Status: {item.status}</p>
                      <p>Score: {item.runs}/{item.wickets}</p>
                      <p>Balls: {item.balls}</p>

                      {item.status === "Upcoming" && (
                        <button
                          onClick={() => handleStartMatch(item._id)}
                        >
                          ▶ Start Match
                        </button>
                      )}

                      {item.status === "Live" &&
                      activeMatchId === item._id && (
                        <button
                          onClick={() => handleStopMatch(item._id)}
                        >
                          ⏹ Stop Match
                        </button>
                      )}

                      {item.status === "Live" &&
                      activeMatchId !== item._id && (
                        <p>This match is marked Live.</p>
                      )}

                      {item.status !== "Live" && (
                        <button
                          onClick={() => handleDeleteMatch(item._id)}
                        >
                          Delete Match
                        </button>
                      )}
                    </div>
                  ))
                )}

                <button onClick={() => setActiveTab("Live")}>
                  View Live Match
                </button>
              </section>

              {/* User Management */}
              <section className="panel">
                <h3>👥 User Management</h3>
                <p>View registered users and their account roles.</p>

                <button
                  type="button"
                  onClick={fetchManagedUsers}
                  disabled={usersLoading}
                >
                  {usersLoading ? "Loading Users..." : "🔄 Refresh Users"}
                </button>

                {usersMessage && (
                  <p className="auth-message">{usersMessage}</p>
                )}

                {usersLoading && managedUsers.length === 0 ? (
                  <p>Loading registered users...</p>
                ) : managedUsers.length === 0 ? (
                  <p>No registered users found.</p>
                ) : (
                  <div className="user-management-list">
                    {managedUsers.map((user) => (
                      <div className="panel" key={user._id}>
                        <h4>{user.name || "Unnamed User"}</h4>
                        <p>Email: {user.email || "Not available"}</p>
                        <p>Role: {user.role || "Fan"}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Match Statistics */}
              <section className="panel">
                <h3>📊 Match Statistics</h3>
                <p>Total Runs: {match.runs}</p>
                <p>Total Wickets: {match.wickets}</p>
                <p>Total Balls: {match.balls}</p>
              </section>
            </div>
          </section>
        ) : (
          <>
            <div className="live-label">
              {match.status === "Live"
                ? "🔴 LIVE MATCH"
                : match.status === "Completed"
                ? "🏁 COMPLETED MATCH"
                : "🏏 UPCOMING MATCH"}
            </div>

            <p>Backend Status: {serverStatus}</p>

            {/* Scorecard */}
            <section className="score-card">
              <p className="match-title">
                {match.team1 && match.team2
                  ? `${match.team1.toUpperCase()} vs ${match.team2.toUpperCase()}`
                  : "No match selected"}
              </p>

              <div className="teams">
                <div className="team">
                  <div className="flag">🏏</div>
                  <h2>{currentBattingTeam || "Batting Team"}</h2>
                  <p className="small-text">Batting</p>
                  <p className="score">
                    {match.runs}/{match.wickets}
                  </p>
                  <p className="overs">
                    {overs}.{ballsInOver} Overs
                  </p>
                  {match.innings === 2 && target !== null && (
                    <p className="overs">
                      {targetReached
                        ? "Target reached"
                        : `Needs ${runsNeeded} run(s) to win`}
                    </p>
                  )}
                </div>

                <div className="vs">VS</div>

                <div className="team">
                  <div className="flag">🏏</div>
                  <h2>{currentBowlingTeam || "Bowling Team"}</h2>
                  <p className="small-text">Bowling</p>
                  <p className="score">
                    {match.innings === 1
                      ? "Yet to bat"
                      : firstInningsScore != null
                      ? `${firstInningsScore}/10 max wickets`
                      : "First innings score"}
                  </p>
                  <p className="overs">
                    Target: {target !== null ? target : "Waiting for 1st innings"}
                  </p>
                </div>
              </div>

              <div className="status">
  {match.status === "Upcoming"
    ? "Waiting for Admin to start the match."
    : match.status === "Completed"
    ? targetReached
      ? `${currentBattingTeam || match.team2} has reached the target and won!`
      : `${currentBowlingTeam || match.team1} wins! Match completed.`
    : match.innings === 1
    ? `${currentBattingTeam || match.team1} is Batting | ${currentBowlingTeam || match.team2} is Bowling`
    : match.innings === 2
    ? `${currentBattingTeam || match.team2} is Batting | ${currentBowlingTeam || match.team1} is Bowling`
    : "Match is in progress"}
</div>
            </section>

            {/* Content Grid */}
            <div className="content-grid">
              {/* Ball-by-Ball Commentary */}
              <section className="panel">
                <h2>🏏 Ball-by-Ball Commentary</h2>

                <p className="small-text">
                  Live commentary updates every 3 seconds
                </p>

                {match.feed.length === 0 ? (
                  <p>Waiting for the first ball...</p>
                ) : (
                  <div className="commentary-feed">
                    {match.feed.map((ball) => (
                      <div
                        className={getBallClass(ball.outcome)}
                        key={`${ball.innings || 1}-${ball.seq}`}
                      >
                        <span className="ball-number">
                          {ball.innings ? `I${ball.innings} ` : ""}
                          {ball.over}.{ball.ball}
                        </span>

                        <span className="ball-result">
                          {ball.outcome === "W"
                            ? "🔴 WICKET"
                            : ball.outcome === 4
                            ? "🏏 FOUR"
                            : ball.outcome === 6
                            ? "🚀 SIX"
                            : ball.outcome === 0
                            ? "⚪ DOT"
                            : `${ball.outcome} RUN(S)`}
                        </span>

                        <span className="ball-description">
                          {ball.description}
                        </span>

                        <span className="ball-score">
                          Score: {ball.runs}/{ball.wickets}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* AI Commentary */}
              <section className="panel">
                <h2>🤖 AI Match Commentary</h2>

                {match.feed.length > 0 ? (
                  <>
                    <div className="ai-commentary">
                      <h3>🏏 Live Match Analysis</h3>

                      <p>
                        {currentBattingTeam || "The batting team"} is currently at{" "}
                        {match.runs}/{match.wickets} after{" "}
                        {overs}.{ballsInOver} overs.
                      </p>

                      <p>
                        Latest Ball: {match.feed[0].over}.
                        {match.feed[0].ball}
                      </p>

                      <p>{match.feed[0].description}</p>

                      {match.feed[0].outcome === "W" && (
                        <p>
                          ⚠️ A wicket has fallen! The batting team
                          needs to rebuild.
                        </p>
                      )}

                      {match.feed[0].outcome === 4 && (
                        <p>
                          🔥 A boundary! The batting side is gaining
                          momentum.
                        </p>
                      )}

                      {match.feed[0].outcome === 6 && (
                        <p>
                          🚀 A massive six! Excellent scoring
                          momentum.
                        </p>
                      )}

                      {match.feed[0].outcome === 0 && (
                        <p>
                          🎯 A dot ball. The bowling side is applying
                          pressure.
                        </p>
                      )}

                      <p>Current Run Rate: {currentRunRate}</p>
                    </div>

                    <div className="ai-label">
                      Smart Live Commentary Demo
                    </div>
                  </>
                ) : (
                  <p>Waiting for match updates...</p>
                )}
              </section>

              {/* Predictions */}
              <section className="panel">
                <h2>🎯 Predict Next Over</h2>

                <p>Predict the runs and wickets for the next over.</p>

                {!loggedInUser ? (
                  <p className="small-text">
                    Please login to submit a prediction.
                  </p>
                ) : match.status !== "Live" ? (
                  <p className="small-text">
                    Predictions are available when a match is live.
                  </p>
                ) : (
                  <form onSubmit={handleSubmitPrediction}>
                    <label>Predicted Runs (0–36)</label>

                    <input
                      type="number"
                      min="0"
                      max="36"
                      value={predictedRuns}
                      onChange={(e) => setPredictedRuns(e.target.value)}
                      required
                    />

                    <label>Predicted Wickets (0–10)</label>

                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={predictedWickets}
                      onChange={(e) =>
                        setPredictedWickets(e.target.value)
                      }
                      required
                    />

                    <button
                      type="submit"
                      disabled={predictionLoading}
                    >
                      {predictionLoading
                        ? "Submitting..."
                        : "Submit Prediction"}
                    </button>
                  </form>
                )}

                {predictionMessage && (
                  <p className="auth-message">
                    {predictionMessage}
                  </p>
                )}

                <hr />

                <h3>📋 My Predictions</h3>

                {myPredictions.length === 0 ? (
                  <p>No predictions submitted yet.</p>
                ) : (
                  myPredictions.map((item) => (
                    <div className="leader" key={item._id}>
                      <span>
                        {item.innings ? `Innings ${item.innings} — ` : ""}Over {item.overNumber}: {item.predictedRuns}{" "}
                        runs, {item.predictedWickets} wickets
                      </span>

                      <strong>{item.points || 0} pts</strong>
                    </div>
                  ))
                )}
              </section>

              {/* Leaderboard */}
              <section className="panel">
                <h2>🏆 Fan Prediction Leaderboard</h2>

                {!loggedInUser ? (
                  <p>Please login to view the leaderboard.</p>
                ) : leaderboard.length === 0 ? (
                  <p>No leaderboard points available yet.</p>
                ) : (
                  <>
                    <div className="leaderboard-header">
                      <span>Rank / Fan</span>
                      <span>Points</span>
                    </div>

                    {leaderboard.map((item, index) => {
                      const rank = index + 1;

                      const medal =
                        rank === 1
                          ? "🥇"
                          : rank === 2
                          ? "🥈"
                          : rank === 3
                          ? "🥉"
                          : `${rank}.`;

                      return (
                        <div
                          className="leader"
                          key={item.userId || item._id || index}
                        >
                          <div className="leader-info">
                            <span className="leader-rank">{medal}</span>

                            <div>
                              <strong>{item.name || "Fan"}</strong>

                              <p className="leader-stats">
                                {item.scoredPredictions || 0} scored /{" "}
                                {item.totalPredictions || 0} predictions
                              </p>
                            </div>
                          </div>

                          <strong className="leader-points">
                            {item.totalPoints ?? 0} pts
                          </strong>
                        </div>
                      );
                    })}
                  </>
                )}

                <button
                  type="button"
                  onClick={fetchPredictionData}
                  disabled={!loggedInUser || !activeMatchId}
                >
                  🔄 Refresh Leaderboard
                </button>
              </section>

              {/* Fan Chat */}
              <section className="panel chat-panel">
                <h2>💬 Fan Chat</h2>

                <p className="small-text">
                  Chat with other cricket fans in real time.
                </p>

                <div className="chat-messages">
                  {chatMessages.length === 0 ? (
                    <p>No messages yet. Start the conversation!</p>
                  ) : (
                    chatMessages.map((message) => (
                      <div
                        className="chat-message"
                        key={message.id}
                      >
                        <div className="chat-message-header">
                          <strong>{message.name}</strong>

                          <span className="chat-time">
                            {new Date(
                              message.timestamp
                            ).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit"
                            })}
                          </span>
                        </div>

                        <p>{message.message}</p>
                      </div>
                    ))
                  )}
                </div>

                {loggedInUser ? (
                  <form onSubmit={handleSendChatMessage}>
                    <input
                      type="text"
                      placeholder="Type your message..."
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      maxLength={300}
                      disabled={chatSending}
                    />

                    <p className="small-text">
                      {chatInput.length}/300 characters
                    </p>

                    <button
                      type="submit"
                      disabled={chatSending}
                    >
                      {chatSending ? "Sending..." : "Send Message"}
                    </button>
                  </form>
                ) : (
                  <p>Please login to send chat messages.</p>
                )}

                {chatMessageStatus && (
                  <p className="auth-message">
                    {chatMessageStatus}
                  </p>
                )}
              </section>

              {/* Ask Match */}
              <section className="panel ask-match-panel">
                <h2>🤖 Ask the Match</h2>

                <p>Ask questions about the current match statistics.</p>

                <form className="ask-match-form" onSubmit={handleAskMatch}>
                  <input
                    type="text"
                    placeholder="Try: What is the current score?"
                    value={askQuestion}
                    onChange={(e) => setAskQuestion(e.target.value)}
                    aria-label="Ask a question about the match"
                    required
                  />

                  <button className="ask-button" type="submit">
                    Ask
                  </button>
                </form>

                {askAnswer && (
                  <div className="ask-answer" role="status">
                    <h3>Match Answer</h3>
                    <p>{askAnswer}</p>
                  </div>
                )}
              </section>
            </div>
          </>
        )}

        <footer>
          Krikbuzz Live | Real-time Cricket with AI
        </footer>
      </main>
    </div>
  );
}

export default App;
