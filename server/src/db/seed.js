import bcrypt from 'bcryptjs';
import { pool, query } from '../config/db.js';

async function seed() {
  const email = 'admin@hfadigital.in';
  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);

  if (existing.rows.length > 0) {
    console.log('[seed] admin user already exists, skipping.');
  } else {
    const passwordHash = await bcrypt.hash('ChangeMe123!', 10);
    await query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'owner')`,
      ['Ashek', email, passwordHash]
    );
    console.log(`[seed] created owner user: ${email} / ChangeMe123! (change this password immediately)`);
  }

  await pool.end(); 
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
