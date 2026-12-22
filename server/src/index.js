import 'dotenv/config';
import http from 'http';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { seedDefaultUsers } from './utils/seedUsers.js';
import {
  ensureDemoMatch,
  startDemoSimulator,
  registerSimulatorHooks,
} from './services/ballSimulator.js';
import { initWebSocketHub, warmBallCache } from './ws/wsHub.js';
import {
  scorePredictionsForOver,
  scoreRemainingInningsPredictions,
} from './services/predictionService.js';
import {
  generateAndBroadcastBallCommentary,
  generateAndBroadcastInningsSummary,
} from './services/aiMatchService.js';

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await connectDB();
    await seedDefaultUsers();
    await ensureDemoMatch();
    await warmBallCache('demo');

    // Wire M4 (Predictions) + M6 (AI Commentary) + G2 (AI Innings Summary)
    registerSimulatorHooks({
      onBallCreated: async (payload) => {
        await generateAndBroadcastBallCommentary(payload);
      },
      onOverCompleted: async (payload) => {
        await scorePredictionsForOver(payload);
      },
      onInningsEnded: async ({ match, innings, cycleBalls, scoreboard }) => {
        await scoreRemainingInningsPredictions({
          matchId: match.matchId,
          cycle: match.currentCycle,
          innings,
          cycleBalls,
        });
        await generateAndBroadcastInningsSummary({
          match,
          innings,
          scoreboard,
        });
      },
    });

    const app = createApp();
    const server = http.createServer(app);

    initWebSocketHub(server);
    startDemoSimulator();

    server.listen(PORT, () => {
      console.log(`Krikbuzz Live server running on http://localhost:${PORT}`);
      console.log(`WebSocket endpoint ready at ws://localhost:${PORT}/ws?matchId=demo`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();