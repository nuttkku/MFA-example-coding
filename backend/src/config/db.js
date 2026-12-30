import { Pool } from 'pg';
import { env } from './env.js';

export const pool = new Pool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  max: 10,
});

// Runs fn(client) inside one transaction: COMMIT when it resolves, ROLLBACK when
// it throws. Work that must survive a rejected request (e.g. revoking sessions
// after token reuse) therefore has to *return* its outcome and let the caller
// throw afterwards - throwing inside fn would undo it.
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error', err);
});
