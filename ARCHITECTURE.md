
# Krikbuzz Live - System Architecture

## 1. Project Overview

Krikbuzz Live is a real-time cricket match simulator that allows fans to follow live scores, receive ball-by-ball commentary, participate in match predictions, view leaderboard rankings, and communicate through fan chat.

The application uses a React frontend, Node.js and Express backend, MongoDB database, and Socket.IO for real-time communication.

## 2. Architecture Diagram

```mermaid
flowchart TD
    A[Fan / Admin] --> B[React Frontend - Vite]
    B --> C[Express REST API]
    B <--> D[Socket.IO]
    C --> E[JWT Authentication]
    C --> F[MongoDB Database]
    D --> G[Live Match Simulator]
    G --> F
    G --> D
    F --> H[Match Data]
    F --> I[User Data]
    F --> J[Prediction Data]
```

## 3. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React |
| Frontend tooling | Vite |
| Styling | CSS |
| Backend | Node.js |
| API framework | Express.js |
| Database | MongoDB |
| ODM | Mongoose |
| Real-time communication | Socket.IO |
| Authentication | JSON Web Token (JWT) |

## 4. Main Modules

### Live Match Simulator
Simulates cricket match progress and updates the scoreboard, overs, runs, wickets, and ball-by-ball commentary.

### Authentication
Provides fan registration and login. JWT is used to authenticate protected requests. Admin access is restricted by role.

### Match Management
Allows administrators to create, manage, start, stop, and delete matches.

### Fan Predictions
Allows authenticated fans to submit score and wicket predictions. Prediction points are awarded based on the implemented scoring rules.

### Leaderboard
Displays fan rankings based on prediction points.

### Fan Chat
Uses Socket.IO for real-time communication between connected fans.

### Ask the Match
Provides rule-based responses to questions about available match statistics.

## 5. Data Model

### User
- Name
- Email
- Password hash
- Role (Fan or Admin)

### Match
- Team names
- Match status
- Runs
- Wickets
- Balls
- Target
- Commentary and match information

### Prediction
- User reference
- Match reference
- Predicted runs
- Predicted wickets
- Points earned

MongoDB stores the application data. Mongoose models define the data structures and relationships.

## 6. API and Communication

The frontend communicates with the backend through REST API endpoints.

Authentication routes:
- `/api/auth`

Match management routes:
- `/api/matches/manage`

Prediction routes:
- `/api/predictions`

Socket.IO is used to broadcast live match updates, commentary, and chat messages to connected clients.

## 7. Design Trade-offs

- **React:** Component-based UI development and reusable interface elements.
- **MongoDB:** Flexible document storage for match and user information.
- **Socket.IO:** Provides real-time updates without repeatedly refreshing the page.
- **JWT:** Enables stateless authentication for protected API requests.
- **Rule-based match analysis:** Keeps the Ask the Match feature simple and avoids requiring an external AI API key.
- **Simulated matches:** Enables testing and demonstration without depending on live cricket data providers.

## 8. Future Improvements

- Integrate official live cricket data APIs.
- Improve AI-powered commentary and match analysis.
- Add automated unit and integration tests.
- Improve monitoring and deployment reliability.
- Add more detailed analytics for fan predictions.
