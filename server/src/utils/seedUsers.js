import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';

export async function seedDefaultUsers() {
  const defaults = [
    {
      name: 'Match Admin',
      email: 'admin@krikbuzz.live',
      password: process.env.ADMIN_SEED_PASSWORD || 'Admin@123',
      role: 'admin',
    },
    {
      name: 'Demo Fan',
      email: 'fan@krikbuzz.live',
      password: process.env.FAN_SEED_PASSWORD || 'Fan@123',
      role: 'fan',
    },
  ];

  for (const acc of defaults) {
    const exists = await User.findOne({ email: acc.email });
    if (!exists) {
      const passwordHash = await bcrypt.hash(acc.password, 10);
      await User.create({
        name: acc.name,
        email: acc.email,
        passwordHash,
        role: acc.role,
      });
      console.log(`Seeded ${acc.role} account: ${acc.email}`);
    }
  }
}