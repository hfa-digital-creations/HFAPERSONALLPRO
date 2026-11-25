import pg from 'pg';
import { env } from './env.js';
import { currentDbOrg, TOUCHES_ISOLATED } from './dbContext.js';

const { Pool } = pg;

// Hosted databases (Render, Supabase, Neon) hand out one DATABASE_URL;
// the local Docker Postgres uses the separate DB_* settings.
export const pool = new Pool(
  process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
        max: 10,
        idleTimeoutMillis: 30000,
      }
    : {
        host: env.db.host,
        port: env.db.port,
        user: env.db.user,
        password: env.db.password,
        database: env.db.name,
        max: 20,
        idleTimeoutMillis: 30000,
      }
);

pool.on('error', (err) => {
  console.error('[db] unexpected error on idle client', err);
});

/**
 * Inside the current transaction: act as the restricted role hfa_app with the
 * request's organization, so row-level security (migration 100) only exposes
 * that organization's rows of the isolated tables. Both settings are LOCAL —
 * they end with the transaction and never leak to the next user of the
 * pooled connection.
 */
async function scopeTransaction(client, orgId) {
  await client.query('SET LOCAL ROLE hfa_app');
  await client.query("SELECT set_config('app.org_id', $1, true)", [orgId]);
}

export async function query(text, params) {
  const orgId = currentDbOrg();
  // Fast path: no organization, or the query doesn't touch an isolated table.
  if (!orgId || !TOUCHES_ISOLATED.test(text)) return pool.query(text, params);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await scopeTransaction(client, orgId);
    const result = await client.query(text, params);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const orgId = currentDbOrg();
    if (orgId) await scopeTransaction(client, orgId);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
