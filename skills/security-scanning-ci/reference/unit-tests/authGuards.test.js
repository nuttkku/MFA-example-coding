import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { getProvider } from '../src/config/identityProviders.js';
import { requireAuth, requireAuthAllowingPasswordChange } from '../src/middleware/auth.middleware.js';
import { decodeUserHandle } from '../src/services/passkey.service.js';

// The middleware's only database access is loading the user, so stub that query.
function run(middleware, user) {
  mock.method(pool, 'query', async () => ({ rows: [user] }));
  const access_token = jwt.sign({ sub: user.id, typ: 'access' }, env.ACCESS_TOKEN_SECRET);
  return new Promise((resolve) => middleware({ cookies: { access_token } }, {}, resolve));
}

test('a pending password change blocks every route except the ones that opt in', async (t) => {
  t.after(() => mock.restoreAll());
  const pending = { id: 'u1', status: 'active', must_change_password: true };

  const err = await run(requireAuth, pending);
  assert.equal(err.statusCode, 403);
  assert.equal(err.code, 'password_change_required');
  assert.equal(await run(requireAuthAllowingPasswordChange, pending), undefined);
  assert.equal(await run(requireAuth, { ...pending, must_change_password: false }), undefined);
});

test('opting in does not let a disabled account through', async (t) => {
  t.after(() => mock.restoreAll());
  const err = await run(requireAuthAllowingPasswordChange, {
    id: 'u1',
    status: 'disabled',
    must_change_password: true,
  });
  assert.equal(err.statusCode, 403);
  assert.equal(err.code, undefined);
});

test('provider ids from the URL never resolve inherited properties', () => {
  assert.equal(getProvider('__proto__'), undefined);
  assert.equal(getProvider('constructor'), undefined);
  assert.equal(getProvider('keycloak').enabled, false);
});

test('a malformed passkey user handle is a mismatch, not an exception', () => {
  assert.equal(decodeUserHandle(Buffer.from('some-user-id').toString('base64url')), 'some-user-id');
  for (const bad of [42, {}, ['a'], '***']) assert.doesNotThrow(() => decodeUserHandle(bad));
  assert.equal(decodeUserHandle(42), null);
});
