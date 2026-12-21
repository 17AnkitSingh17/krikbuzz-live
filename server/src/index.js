import 'dotenv/config';
import http from 'http';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { seedDefaultUsers } from './utils/seedUsers.js';

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await connectDB();
    await seedDefaultUsers();

    const app = createApp();
    const server = http.createServer(app);

    server.listen(PORT, () => {
      console.log(`Krikbuzz Live server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();