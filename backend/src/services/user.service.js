import { pool, withTransaction } from '../config/db.js';

const PUBLIC_COLUMNS = `
  id, email, full_name, role, status, totp_enabled, must_change_password,
  failed_login_attempts, locked_until, created_at, updated_at,
  (password_hash IS NOT NULL) AS has_password
`;

export async function findByEmail(email) {
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
  return rows[0] ?? null;
}

export async function findById(id) {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function listUsers({ search, limit = 50, offset = 0 }) {
  const { rows } = await pool.query(
    `SELECT ${PUBLIC_COLUMNS} FROM users
     WHERE $1::text IS NULL OR email ILIKE '%' || $1 || '%' OR full_name ILIKE '%' || $1 || '%'
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [search ?? null, limit, offset],
  );
  return rows;
}

export async function createUser({ email, fullName, passwordHash, role }) {
  const { rows } = await pool.query(
    `INSERT INTO users (email, full_name, password_hash, role, must_change_password)
     VALUES ($1, $2, $3, $4, TRUE)
     RETURNING ${PUBLIC_COLUMNS}`,
    [email.toLowerCase(), fullName, passwordHash, role],
  );
  return rows[0];
}

export async function updateRoleAndStatus(id, { role, status }) {
  const { rows } = await pool.query(
    `UPDATE users SET
       role = COALESCE($2, role),
       status = COALESCE($3, status),
       updated_at = now()
     WHERE id = $1
     RETURNING ${PUBLIC_COLUMNS}`,
    [id, role ?? null, status ?? null],
  );
  return rows[0] ?? null;
}

export async function setPasswordHash(id, passwordHash, { mustChangePassword = false } = {}) {
  await pool.query(`UPDATE users SET password_hash = $2, must_change_password = $3, updated_at = now() WHERE id = $1`, [
    id,
    passwordHash,
    mustChangePassword,
  ]);
}

export async function clearMustChangePassword(id) {
  await pool.query('UPDATE users SET must_change_password = FALSE, updated_at = now() WHERE id = $1', [id]);
}

export async function setTotpSecretPending(id, encryptedSecret) {
  await pool.query(
    `UPDATE users SET totp_secret_enc = $2, totp_enabled = FALSE, totp_last_used_step = NULL, updated_at = now()
     WHERE id = $1`,
    [id, encryptedSecret],
  );
}

export async function enableTotp(id) {
  await pool.query('UPDATE users SET totp_enabled = TRUE, updated_at = now() WHERE id = $1', [id]);
}

export async function resetTwoFactor(id) {
  await withTransaction(async (db) => {
    await db.query(
      `UPDATE users SET totp_enabled = FALSE, totp_secret_enc = NULL, totp_last_used_step = NULL,
         failed_2fa_attempts = 0, twofa_locked_until = NULL, updated_at = now()
       WHERE id = $1`,
      [id],
    );
    await db.query('DELETE FROM backup_codes WHERE user_id = $1', [id]);
    // A 2FA reset means "lost the device" - the passkeys may be on that device.
    await db.query('DELETE FROM webauthn_credentials WHERE user_id = $1', [id]);
  });
}

// Atomically records `step` as the last accepted TOTP time-step, but only if it
// is newer than the one already stored. Returns false when the code's step was
// already used (a replay), including when two requests race with the same code.
export async function claimTotpStep(id, step) {
  const { rowCount } = await pool.query(
    `UPDATE users SET totp_last_used_step = $2, updated_at = now()
     WHERE id = $1 AND (totp_last_used_step IS NULL OR totp_last_used_step < $2)`,
    [id, step],
  );
  return rowCount === 1;
}

// Unlike the password counter below, this one does NOT start over when a lock
// expires: whoever gets here already has the password, and a fresh budget every
// 15 minutes would allow ~480 guesses a day instead of ~96. Only a successful
// 2FA check or an admin clears it.
export async function recordFailedTwoFactor(id, { maxAttempts, lockMinutes }) {
  await pool.query(
    `UPDATE users SET
       failed_2fa_attempts = failed_2fa_attempts + 1,
       twofa_locked_until = CASE
         WHEN failed_2fa_attempts + 1 >= $2 THEN now() + ($3 || ' minutes')::interval
         ELSE twofa_locked_until
       END,
       updated_at = now()
     WHERE id = $1`,
    [id, maxAttempts, lockMinutes],
  );
}

// Only called after a successful 2FA check (or by an admin) - never after a
// successful password check, otherwise someone holding the password could
// reset the counter between guesses just by logging in again.
export async function resetFailedTwoFactor(id) {
  await pool.query(
    'UPDATE users SET failed_2fa_attempts = 0, twofa_locked_until = NULL, updated_at = now() WHERE id = $1',
    [id],
  );
}

// Once a lock has expired the count starts again at 1; otherwise a single typo
// after the wait would lock the account straight away.
export async function recordFailedLogin(id, { maxAttempts, lockMinutes }) {
  const { rows } = await pool.query(
    `UPDATE users u SET
       failed_login_attempts = n.attempts,
       locked_until = CASE WHEN n.attempts >= $2 THEN now() + ($3 || ' minutes')::interval END,
       updated_at = now()
     FROM (
       SELECT id, CASE WHEN locked_until <= now() THEN 1 ELSE failed_login_attempts + 1 END AS attempts
       FROM users WHERE id = $1 FOR UPDATE
     ) n
     WHERE u.id = n.id
     RETURNING failed_login_attempts, locked_until`,
    [id, maxAttempts, lockMinutes],
  );
  return rows[0];
}

export async function resetFailedLogins(id) {
  await pool.query(
    'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = now() WHERE id = $1',
    [id],
  );
}

export async function findByOAuthIdentity(provider, providerUserId) {
  const { rows } = await pool.query(
    `SELECT u.* FROM oauth_identities oi
     JOIN users u ON u.id = oi.user_id
     WHERE oi.provider = $1 AND oi.provider_user_id = $2`,
    [provider, providerUserId],
  );
  return rows[0] ?? null;
}

export async function linkOAuthIdentity(userId, provider, providerUserId, email) {
  await pool.query(
    `INSERT INTO oauth_identities (user_id, provider, provider_user_id, email)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (provider, provider_user_id) DO NOTHING`,
    [userId, provider, providerUserId, email],
  );
}

// The account and its identity are created together: a failure in between would
// leave an account nobody can sign in to. Throws a unique violation if either
// already exists (see isUniqueViolation).
// SSO-provisioned accounts have no local password (password_hash stays NULL)
// and skip must_change_password entirely - there is no password to change
// until/unless an admin sets one later. They still go through the same forced
// 2FA setup as every other account.
export async function createUserFromOAuth({ email, fullName, provider, providerUserId, providerEmail }) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO users (email, full_name, password_hash, role, must_change_password)
       VALUES ($1, $2, NULL, 'user', FALSE)
       RETURNING ${PUBLIC_COLUMNS}`,
      [email.toLowerCase(), fullName],
    );
    await db.query(
      'INSERT INTO oauth_identities (user_id, provider, provider_user_id, email) VALUES ($1, $2, $3, $4)',
      [rows[0].id, provider, providerUserId, providerEmail],
    );
    return rows[0];
  });
}
