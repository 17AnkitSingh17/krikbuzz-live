import 'dotenv/config';
import http from 'http';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { seedDefaultUsers } from './utils/seedUsers.js';
import { ensureDemoMatch, startDemoSimulator } from './services/ballSimulator.js';
import { initWebSocketHub, warmBallCache } from './ws/wsHub.js';

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await connectDB();
    await seedDefaultUsers();
    await ensureDemoMatch();
    await warmBallCache('demo');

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