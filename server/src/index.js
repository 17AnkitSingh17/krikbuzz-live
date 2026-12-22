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

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await connectDB();
    await seedDefaultUsers();
    await ensureDemoMatch();
    await warmBallCache('demo');

    // Wire M4 automatic prediction scoring on over & innings end
    registerSimulatorHooks({
      onOverCompleted: async (payload) => {
        await scorePredictionsForOver(payload);
      },
      onInningsEnded: async ({ match, innings, cycleBalls }) => {
        await scoreRemainingInningsPredictions({
          matchId: match.matchId,
          cycle: match.currentCycle,
          innings,
          cycleBalls,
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