const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');

const { apiEnvironment } = require('../packages/config/dist/index.js');
const {
  RegisterRequestSchema,
} = require('../packages/shared/dist/index.js');
const { createRdsPoolConfig } = require('../apps/api/dist/db/rds-pool.js');
const { AuthRepository } = require('../apps/api/dist/db/repositories/auth.repository.js');
const { AuthService } = require('../apps/api/dist/auth/auth.service.js');
const { createZodBodyMiddleware } = require('../apps/api/dist/common/zod-validation.middleware.js');
const { PasswordService } = require('../apps/api/dist/security/password.js');
const { PhoneEncryptionService } = require('../apps/api/dist/security/phone-crypto.js');
const { TokenService } = require('../apps/api/dist/security/tokens.js');

function createTestConfig() {
  return apiEnvironment.parse({
    PORT: '3000',
    DATABASE_URL:
      'postgresql://erasmus_app:secret@erasmus-db.eu-central-1.rds.amazonaws.com:5432/erasmus_buddy?sslmode=require',
    DATABASE_POOL_MAX: '10',
    DATABASE_CONNECT_TIMEOUT_MS: '5000',
    DATABASE_IDLE_TIMEOUT_MS: '30000',
    JWT_ACCESS_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
    JWT_ISSUER: 'erasmus-buddy-api',
    JWT_AUDIENCE: 'erasmus-buddy-mobile',
    JWT_ACCESS_TTL_SECONDS: '900',
    REFRESH_TOKEN_TTL_DAYS: '30',
    PHONE_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
  });
}

/**
 * In-memory PostgreSQL query harness faithfully simulating the exact SQL
 * statements executed against `core.users`, `core.user_profiles`,
 * `core.consent_logs`, `core.refresh_tokens`, and `core.push_tokens`.
 */
function createInMemoryCoreDb() {
  const users = new Map();
  const profiles = new Map();
  const consentLogs = [];
  const refreshTokens = new Map();
  const pushTokens = new Map();

  const db = {
    state: { users, profiles, consentLogs, refreshTokens, pushTokens },
    async withTransaction(work) {
      return work(db);
    },
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.startsWith('SELECT id, email, password_hash') && normalized.includes('FROM core.users WHERE email = $1')) {
        const email = params[0];
        const found = [...users.values()].find((u) => u.email === email);
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('SELECT id, email, password_hash') && normalized.includes('FROM core.users WHERE id = $1')) {
        const found = users.get(params[0]);
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('SELECT user_id, first_name') && normalized.includes('FROM core.user_profiles WHERE user_id = $1')) {
        const found = profiles.get(params[0]);
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('INSERT INTO core.users')) {
        const [email, passwordHash, role, locale] = params;
        const duplicate = [...users.values()].find((u) => u.email === email);
        if (duplicate) {
          const err = new Error('duplicate key value violates unique constraint');
          err.code = '23505';
          throw err;
        }
        const now = new Date();
        const row = {
          id: randomUUID(),
          email,
          password_hash: passwordHash,
          email_verified_at: null,
          role,
          account_status: 'pending_edu_verification',
          locale,
          is_student_verified: false,
          university_id: null,
          verified_at: null,
          is_admin: false,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        };
        users.set(row.id, row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('INSERT INTO core.consent_logs')) {
        const [userId, consentType, policyVersion, isGranted] = params;
        const row = {
          id: randomUUID(),
          user_id: userId,
          consent_type: consentType,
          policy_version: policyVersion,
          is_granted: isGranted,
          timestamp: new Date(),
        };
        consentLogs.push(row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('INSERT INTO core.refresh_tokens')) {
        const [userId, familyId, tokenHash, expiresAt] = params;
        const row = {
          id: randomUUID(),
          user_id: userId,
          family_id: familyId,
          token_hash: Buffer.from(tokenHash),
          expires_at: expiresAt,
          revoked_at: null,
          replaced_by_token_id: null,
          created_at: new Date(),
        };
        refreshTokens.set(row.id, row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('SELECT id, user_id, family_id, token_hash') && normalized.includes('FROM core.refresh_tokens WHERE token_hash = $1')) {
        const target = Buffer.from(params[0]);
        const found = [...refreshTokens.values()].find((r) => r.token_hash.equals(target));
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('UPDATE core.refresh_tokens SET revoked_at = now(), replaced_by_token_id = $2 WHERE id = $1')) {
        const [oldId, newId] = params;
        const row = refreshTokens.get(oldId);
        if (row) {
          row.revoked_at = new Date();
          row.replaced_by_token_id = newId;
        }
        return { rows: [], rowCount: row ? 1 : 0 };
      }

      if (normalized.startsWith('UPDATE core.refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE family_id = $1')) {
        const familyId = params[0];
        let count = 0;
        for (const row of refreshTokens.values()) {
          if (row.family_id === familyId) {
            row.revoked_at = row.revoked_at ?? new Date();
            count += 1;
          }
        }
        return { rows: [], rowCount: count };
      }

      if (normalized.startsWith('SELECT avatar_storage_key FROM core.user_profiles WHERE user_id = $1')) {
        const profile = profiles.get(params[0]);
        return {
          rows: profile ? [{ avatar_storage_key: profile.avatar_storage_key }] : [],
          rowCount: profile ? 1 : 0,
        };
      }

      if (normalized.startsWith('DELETE FROM core.push_tokens WHERE user_id = $1')) {
        const userId = params[0];
        let removed = 0;
        for (const [id, token] of pushTokens.entries()) {
          if (token.user_id === userId) {
            pushTokens.delete(id);
            removed += 1;
          }
        }
        return { rows: [], rowCount: removed };
      }

      if (normalized.startsWith('DELETE FROM core.refresh_tokens WHERE user_id = $1')) {
        const userId = params[0];
        let removed = 0;
        for (const [id, token] of refreshTokens.entries()) {
          if (token.user_id === userId) {
            refreshTokens.delete(id);
            removed += 1;
          }
        }
        return { rows: [], rowCount: removed };
      }

      if (normalized.startsWith('DELETE FROM core.user_profiles WHERE user_id = $1')) {
        const deleted = profiles.delete(params[0]);
        return { rows: [], rowCount: deleted ? 1 : 0 };
      }

      if (normalized.startsWith('UPDATE core.users SET email = NULL')) {
        const user = users.get(params[0]);
        if (!user || user.account_status === 'deleted') {
          return { rows: [], rowCount: 0 };
        }
        const deletedAt = new Date();
        user.email = null;
        user.password_hash = null;
        user.email_verified_at = null;
        user.role = null;
        user.is_student_verified = false;
        user.university_id = null;
        user.verified_at = null;
        user.account_status = 'deleted';
        user.deleted_at = deletedAt;
        user.updated_at = deletedAt;
        return { rows: [{ deleted_at: deletedAt }], rowCount: 1 };
      }

      throw new Error(`Unhandled SQL in test harness: ${normalized}`);
    },
  };

  return db;
}

test('AWS RDS pool config enforces sslmode=require and rejectUnauthorized=true', () => {
  const config = createTestConfig();
  const poolConfig = createRdsPoolConfig(config);
  assert.deepEqual(poolConfig.ssl, { rejectUnauthorized: true });
  assert.doesNotMatch(poolConfig.connectionString, /sslmode=/);

  assert.throws(() => {
    createRdsPoolConfig({
      ...config,
      DATABASE_URL:
        'postgresql://user:pass@rds.amazonaws.com:5432/db?sslmode=disable',
    });
  }, /Insecure PostgreSQL sslmode/);
});

test('AES-256-GCM phone encryption encrypts, decrypts, and rejects tampering', () => {
  const config = createTestConfig();
  const phoneCrypto = new PhoneEncryptionService(config);
  const userId = randomUUID();
  const phone = '+4915123456789';

  const encryptedA = phoneCrypto.encryptPhone(phone, userId);
  const encryptedB = phoneCrypto.encryptPhone(phone, userId);

  assert.match(
    encryptedA,
    /^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/,
  );
  assert.notEqual(encryptedA, encryptedB);
  assert.equal(phoneCrypto.decryptPhone(encryptedA, userId), phone);

  // Mismatched AAD must fail authentication
  assert.throws(() => {
    phoneCrypto.decryptPhone(encryptedA, randomUUID());
  });

  // Tampered ciphertext must fail GCM authentication
  const parts = encryptedA.split(':');
  parts[3] = `${parts[3].slice(0, -2)}AA`;
  assert.throws(() => {
    phoneCrypto.decryptPhone(parts.join(':'), userId);
  });
});

test('Zod validation middleware returns structured { code, message, fieldErrors } envelope', () => {
  const middleware = createZodBodyMiddleware(RegisterRequestSchema);
  let statusCode = 0;
  let jsonBody = null;
  let nextCalled = false;

  const req = {
    body: {
      email: 'elif.kaya@itu.edu.tr',
      password: 'SecurePassword2026!',
      role: 'incoming',
      privacy_notice_read: false,
      marketing_opt_in: false,
    },
  };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      jsonBody = payload;
      return this;
    },
  };

  middleware(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(statusCode, 400);
  assert.equal(jsonBody.code, 'VALIDATION_ERROR');
  assert.ok(Array.isArray(jsonBody.fieldErrors.privacy_notice_read));
});

test('registration succeeds with declined marketing consent and writes immutable core.consent_logs', async () => {
  const config = createTestConfig();
  const db = createInMemoryCoreDb();
  const repo = new AuthRepository(db);
  const passwordService = new PasswordService();
  const tokenService = new TokenService(config);
  const deletedStorageKeys = [];
  const authService = new AuthService(repo, passwordService, tokenService, {
    async deleteObject(key) {
      deletedStorageKeys.push(key);
    },
  });

  const payload = RegisterRequestSchema.parse({
    email: 'Elif.Kaya@ITU.edu.tr',
    password: 'ErasmusStrongPass2026!',
    role: 'incoming',
    policy_version: '2026-11-v1',
    privacy_notice_read: true,
    explicit_location_matching: true,
    explicit_cross_border_transfer: false,
    marketing_opt_in: false,
  });

  const result = await authService.register(payload);

  assert.equal(result.role, 'incoming');
  assert.deepEqual(result.authState, { status: 'pending_edu_verification' });
  assert.equal(result.expiresInSeconds, 900);
  assert.ok(result.refreshToken.length >= 32);

  // Verify Access JWT claims
  const claims = tokenService.verifyAccessToken(result.accessToken);
  assert.ok(claims !== null);
  assert.equal(claims.sub, result.userId);
  assert.equal(claims.role, 'incoming');

  // Verify Argon2id hash persisted (never plaintext)
  const storedUser = db.state.users.get(result.userId);
  assert.ok(storedUser.password_hash.startsWith('$argon2id$'));
  assert.equal(storedUser.email, 'elif.kaya@itu.edu.tr');

  // Verify 4 immutable consent rows written with marketing=false allowed
  const consents = db.state.consentLogs.filter((c) => c.user_id === result.userId);
  assert.equal(consents.length, 4);
  const byType = Object.fromEntries(consents.map((c) => [c.consent_type, c.is_granted]));
  assert.deepEqual(byType, {
    information_notice: true,
    location_matching: true,
    cross_border_transfer: false,
    marketing: false,
  });

  // Verify refresh token is stored hashed as 32-byte SHA-256 digest
  const storedTokens = [...db.state.refreshTokens.values()];
  assert.equal(storedTokens.length, 1);
  assert.equal(storedTokens[0].token_hash.byteLength, 32);
  assert.deepEqual(
    storedTokens[0].token_hash,
    tokenService.hashRefreshToken(result.refreshToken),
  );
  assert.equal(deletedStorageKeys.length, 0);
});

test('refresh rotates tokens and revokes entire token family on reuse', async () => {
  const config = createTestConfig();
  const db = createInMemoryCoreDb();
  const repo = new AuthRepository(db);
  const passwordService = new PasswordService();
  const tokenService = new TokenService(config);
  const authService = new AuthService(repo, passwordService, tokenService, {
    async deleteObject() {},
  });

  const reg = await authService.register(
    RegisterRequestSchema.parse({
      email: 'lukas.berger@tum.de',
      password: 'MunichBuddyPass2026!',
      role: 'local_buddy',
      privacy_notice_read: true,
      marketing_opt_in: false,
    }),
  );

  // Rotate token1 -> token2
  const rotated = await authService.refresh({ refreshToken: reg.refreshToken });
  assert.notEqual(rotated.refreshToken, reg.refreshToken);
  assert.equal(rotated.expiresInSeconds, 900);

  // Replay old token1 -> must fail with 401 AND revoke token2's family
  await assert.rejects(
    () => authService.refresh({ refreshToken: reg.refreshToken }),
    (err) => err.errorCode === 'UNAUTHORIZED',
  );

  // Because token family was revoked on reuse, token2 must now also be rejected
  await assert.rejects(
    () => authService.refresh({ refreshToken: rotated.refreshToken }),
    (err) => err.errorCode === 'UNAUTHORIZED',
  );

  // Fresh login + explicit logout revokes session
  const loginRes = await authService.login({
    email: 'lukas.berger@tum.de',
    password: 'MunichBuddyPass2026!',
  });
  const logoutRes = await authService.logout({
    refreshToken: loginRes.refreshToken,
  });
  assert.deepEqual(logoutRes, { revoked: true });

  await assert.rejects(
    () => authService.refresh({ refreshToken: loginRes.refreshToken }),
    (err) => err.errorCode === 'UNAUTHORIZED',
  );
});

test('DELETE /account performs hard delete of profile/tokens/push_tokens, purges storage photo, and anonymizes core.users', async () => {
  const config = createTestConfig();
  const db = createInMemoryCoreDb();
  const repo = new AuthRepository(db);
  const passwordService = new PasswordService();
  const tokenService = new TokenService(config);
  const phoneCrypto = new PhoneEncryptionService(config);
  const deletedStorageKeys = [];

  const authService = new AuthService(repo, passwordService, tokenService, {
    async deleteObject(key) {
      deletedStorageKeys.push(key);
    },
  });

  const reg = await authService.register(
    RegisterRequestSchema.parse({
      email: 'sofia.rossi@unibo.it',
      password: 'BolognaErasmus2026!',
      role: 'incoming',
      privacy_notice_read: true,
      marketing_opt_in: false,
    }),
  );

  // Seed profile (with AES-256-GCM encrypted phone and avatar) and push token
  db.state.profiles.set(reg.userId, {
    user_id: reg.userId,
    first_name: 'Sofia',
    last_name: 'Rossi',
    name_display_mode: 'first',
    age: 21,
    degree_level: 'bachelor',
    home_university_id: randomUUID(),
    home_university_name: 'University of Bologna',
    home_city: 'Bologna',
    host_university_id: null,
    host_university_name: null,
    host_city: 'Berlin',
    approximate_district: 'Mitte',
    goals: ['city_tour', 'campus'],
    languages: ['en', 'it'],
    avatar_storage_key: `avatars/${reg.userId}/profile.webp`,
    avatar_exif_stripped: true,
    home_phone_encrypted: phoneCrypto.encryptPhone('+393401234567', reg.userId),
    secondary_emergency_phone_encrypted: null,
    learning_agreement_status: 'deferred',
    is_available_for_matching: true,
    created_at: new Date(),
    updated_at: new Date(),
  });

  db.state.pushTokens.set(randomUUID(), {
    user_id: reg.userId,
    expo_push_token: 'ExponentPushToken[test-token-123]',
  });

  const deletion = await authService.deleteAccount(reg.userId);
  assert.equal(deletion.deleted, true);
  assert.ok(deletion.deletedAt.length > 0);

  // Verify profile, push tokens, and refresh tokens were hard-deleted
  assert.equal(db.state.profiles.has(reg.userId), false);
  assert.equal(db.state.pushTokens.size, 0);
  assert.equal(db.state.refreshTokens.size, 0);

  // Verify avatar storage object was purged
  assert.deepEqual(deletedStorageKeys, [`avatars/${reg.userId}/profile.webp`]);

  // Verify core.users row is irreversibly anonymized
  const anonymizedUser = db.state.users.get(reg.userId);
  assert.equal(anonymizedUser.email, null);
  assert.equal(anonymizedUser.password_hash, null);
  assert.equal(anonymizedUser.role, null);
  assert.equal(anonymizedUser.is_student_verified, false);
  assert.equal(anonymizedUser.university_id, null);
  assert.equal(anonymizedUser.verified_at, null);
  assert.equal(anonymizedUser.account_status, 'deleted');
  assert.ok(anonymizedUser.deleted_at instanceof Date);

  // Verify deleted account can no longer log in
  await assert.rejects(
    () =>
      authService.login({
        email: 'sofia.rossi@unibo.it',
        password: 'BolognaErasmus2026!',
      }),
    (err) => err.errorCode === 'UNAUTHORIZED',
  );
});
