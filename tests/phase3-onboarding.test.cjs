const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');

const { apiEnvironment } = require('../packages/config/dist/index.js');
const { STUDID_ATTRIBUTION } = require('../packages/shared/dist/index.js');
const { AuthRepository } = require('../apps/api/dist/db/repositories/auth.repository.js');
const { OnboardingRepository } = require('../apps/api/dist/db/repositories/onboarding.repository.js');
const { StudidSecretCryptoService } = require('../apps/api/dist/verification/secret-token-crypto.js');
const { deriveDeterministicUniversityId } = require('../apps/api/dist/verification/entity-mapper.js');
const { StudidProxyClient } = require('../apps/api/dist/verification/studid.client.js');
const { StudidVerificationService } = require('../apps/api/dist/verification/studid.service.js');
const { LaPdfParserService } = require('../apps/api/dist/onboarding/la-pdf-parser.js');
const { OnboardingService } = require('../apps/api/dist/onboarding/onboarding.service.js');

function createTestConfig(overrides = {}) {
  return apiEnvironment.parse({
    PORT: '3000',
    DATABASE_URL:
      'postgresql://erasmus_app:secret@erasmus-db.eu-central-1.rds.amazonaws.com:5432/erasmus_buddy?sslmode=require',
    JWT_ACCESS_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
    PHONE_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
    STUDID_API_BASE_URL: 'https://api.studid.io/v2',
    ...overrides,
  });
}

function createStudidMockDb(seedUsers) {
  const users = new Map(seedUsers.map((u) => [u.id, { ...u }]));
  const profiles = new Map();
  const universityEntitiesByEntityId = new Map();
  const studidVerifications = new Map();
  const verificationMetrics = [];

  const db = {
    state: {
      users,
      profiles,
      universityEntitiesByEntityId,
      studidVerifications,
      verificationMetrics,
    },
    async withTransaction(work) {
      return work(db);
    },
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.startsWith('SELECT id, email, password_hash') && normalized.includes('FROM core.users WHERE id = $1')) {
        const user = users.get(params[0]);
        return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
      }

      if (normalized.startsWith('SELECT user_id, first_name') && normalized.includes('FROM core.user_profiles WHERE user_id = $1')) {
        const profile = profiles.get(params[0]);
        return { rows: profile ? [profile] : [], rowCount: profile ? 1 : 0 };
      }

      if (normalized.startsWith('UPDATE core.users SET role = $2')) {
        const [userId, role] = params;
        const user = users.get(userId);
        if (!user || user.account_status === 'deleted') {
          return { rows: [], rowCount: 0 };
        }
        user.role = role;
        user.updated_at = new Date();
        return { rows: [user], rowCount: 1 };
      }

      if (normalized.startsWith('INSERT INTO core.university_entities')) {
        const [candidateUniversityId, entityId, displayName, countryCode, city] = params;
        const existing = universityEntitiesByEntityId.get(entityId);
        const now = new Date();
        if (existing) {
          existing.display_name = displayName;
          existing.country_code = countryCode ?? existing.country_code;
          existing.city = city ?? existing.city;
          existing.updated_at = now;
          return { rows: [existing], rowCount: 1 };
        }
        const created = {
          university_id: candidateUniversityId,
          entity_id: entityId,
          display_name: displayName,
          country_code: countryCode,
          city,
          created_at: now,
          updated_at: now,
        };
        universityEntitiesByEntityId.set(entityId, created);
        return { rows: [created], rowCount: 1 };
      }

      if (normalized.startsWith('SELECT university_id, entity_id, display_name') && normalized.includes('FROM core.university_entities WHERE university_id = $1')) {
        const found = [...universityEntitiesByEntityId.values()].find(
          (e) => e.university_id === params[0],
        );
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('INSERT INTO core.studid_verifications')) {
        const [
          verificationId,
          userId,
          secretTokenEncrypted,
          callbackStateHash,
          targetPlatform,
          linkExpiresAt,
          expiresAt,
        ] = params;
        const row = {
          verification_id: verificationId,
          user_id: userId,
          secret_token_encrypted: secretTokenEncrypted,
          callback_state_hash: Buffer.from(callbackStateHash),
          target_platform: targetPlatform,
          status: 'pending',
          entity_id: null,
          university_id: null,
          subject_digest: null,
          created_at: new Date(),
          link_expires_at: linkExpiresAt,
          expires_at: expiresAt,
          completed_at: null,
        };
        studidVerifications.set(verificationId, row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('SELECT verification_id, user_id, secret_token_encrypted') && normalized.includes('WHERE verification_id = $1')) {
        const found = studidVerifications.get(params[0]);
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('SELECT verification_id, user_id, secret_token_encrypted') && normalized.includes('WHERE user_id = $1 ORDER BY created_at DESC')) {
        const matching = [...studidVerifications.values()]
          .filter((r) => r.user_id === params[0])
          .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
        const latest = matching[0];
        return { rows: latest ? [latest] : [], rowCount: latest ? 1 : 0 };
      }

      if (normalized.startsWith('SELECT user_id FROM core.studid_verifications WHERE entity_id = $1')) {
        const [entityId, subjectDigest, currentUserId] = params;
        const targetBuf = Buffer.from(subjectDigest);
        const claimed = [...studidVerifications.values()].find(
          (r) =>
            r.entity_id === entityId &&
            r.status === 'verified' &&
            r.user_id !== currentUserId &&
            r.subject_digest !== null &&
            r.subject_digest.equals(targetBuf),
        );
        return {
          rows: claimed ? [{ user_id: claimed.user_id }] : [],
          rowCount: claimed ? 1 : 0,
        };
      }

      if (normalized.startsWith('UPDATE core.studid_verifications SET status = $2')) {
        const [verificationId, status, entityId, universityId, subjectDigest] = params;
        const row = studidVerifications.get(verificationId);
        row.status = status;
        row.secret_token_encrypted = null;
        row.entity_id = entityId;
        row.university_id = universityId;
        row.subject_digest = subjectDigest ? Buffer.from(subjectDigest) : null;
        row.completed_at = new Date();
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('UPDATE core.users SET is_student_verified = TRUE')) {
        const [userId, universityId] = params;
        const user = users.get(userId);
        if (!user || user.account_status === 'deleted') {
          return { rows: [], rowCount: 0 };
        }
        const now = new Date();
        user.is_student_verified = true;
        user.university_id = universityId;
        user.verified_at = now;
        user.email_verified_at = user.email_verified_at ?? now;
        if (user.account_status === 'pending_edu_verification') {
          user.account_status = 'onboarding';
        }
        user.updated_at = now;
        return { rows: [user], rowCount: 1 };
      }

      if (normalized.startsWith('UPDATE core.user_profiles SET home_university_id = $2')) {
        const [userId, universityId, universityName] = params;
        const profile = profiles.get(userId);
        if (profile) {
          profile.home_university_id = universityId;
          profile.home_university_name = universityName;
          profile.updated_at = new Date();
        }
        return { rows: [], rowCount: profile ? 1 : 0 };
      }

      if (normalized.startsWith('UPDATE core.user_profiles SET learning_agreement_status = $2')) {
        const [userId, status, hostUniId, hostUniName, hostCity] = params;
        const profile = profiles.get(userId);
        if (profile) {
          profile.learning_agreement_status = status;
          profile.host_university_id = hostUniId;
          profile.host_university_name = hostUniName;
          profile.host_city = hostCity;
          profile.updated_at = new Date();
        }
        return { rows: [], rowCount: profile ? 1 : 0 };
      }

      if (normalized.startsWith('INSERT INTO analytics.verification_metrics')) {
        const [role, outcome, universityId, durationMs] = params;
        verificationMetrics.push({
          id: randomUUID(),
          role,
          provider: 'studid',
          outcome,
          university_id: universityId,
          duration_ms: durationMs,
          occurred_at: new Date(),
        });
        return { rows: [], rowCount: 1 };
      }

      throw new Error(`Unhandled SQL in Studid test harness: ${normalized}`);
    },
  };

  return db;
}

function makeSeedUser(overrides = {}) {
  const now = new Date();
  return {
    id: randomUUID(),
    email: 'elif.kaya@itu.edu.tr',
    password_hash: '$argon2id$v=19$m=19456,t=2,p=1$stub',
    email_verified_at: null,
    role: 'incoming',
    account_status: 'pending_edu_verification',
    locale: 'en',
    is_student_verified: false,
    university_id: null,
    verified_at: null,
    is_admin: false,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides,
  };
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('Studid v2 start -> callback -> status verifies student SSO, never exposes secretToken, maps entityId consistently, and updates core.users', async () => {
  const userA = makeSeedUser();
  const userB = makeSeedUser({ email: 'second@itu.edu.tr' });
  const db = createStudidMockDb([userA, userB]);
  const config = createTestConfig();

  const capturedRequests = [];
  const studidVerificationId = randomUUID();
  let capturedState = null;
  let capturedSecretToken = null;

  const mockStudidFetch = async (url, init = {}) => {
    capturedRequests.push({ url, init });

    if (url === 'https://api.studid.io/v2/auth/verification' && init.method === 'POST') {
      const parsedBody = JSON.parse(init.body);
      capturedSecretToken = parsedBody.secretToken;
      const redirectUrl = new URL(parsedBody.redirectUrl);
      capturedState = redirectUrl.searchParams.get('state');

      assert.match(capturedSecretToken, /^[a-f0-9]{64}$/);
      assert.equal(parsedBody.serviceName, 'erasmusa');

      return jsonResponse(201, {
        id: studidVerificationId,
        link: `https://app.studid.io/verify/${studidVerificationId}`,
      });
    }

    if (url === `https://api.studid.io/v2/auth/verification/${studidVerificationId}` && init.method === 'GET') {
      assert.equal(init.headers.Authorization, `Bearer ${capturedSecretToken}`);
      return jsonResponse(200, {
        id: studidVerificationId,
        created: new Date().toISOString(),
        session: {
          authIdentifier: 'pairwise-itu-student-001',
          authIdentifierType: 'pairwise-id',
          entityId: 'https://idp.itu.edu.tr/idp/shibboleth',
          affiliations: ['member', 'student'],
          test: false,
        },
      });
    }

    if (url.startsWith('https://api.studid.io/v2/entities/')) {
      return jsonResponse(200, {
        entityID: 'https://idp.itu.edu.tr/idp/shibboleth',
        country: 'TR',
        type: 'live',
        uiInfo: {
          displayNames: [{ lang: 'en', value: 'Istanbul Technical University' }],
        },
      });
    }

    throw new Error(`Unexpected Studid URL: ${url}`);
  };

  const service = new StudidVerificationService(
    config,
    new AuthRepository(db),
    new OnboardingRepository(db),
    new StudidProxyClient(config, mockStudidFetch),
    new StudidSecretCryptoService(config),
  );

  // 1. Start verification
  const started = await service.start(userA.id, { platform: 'ios' });
  assert.equal(started.verificationId, studidVerificationId);
  assert.equal(
    started.authorizationUrl,
    `https://app.studid.io/verify/${studidVerificationId}`,
  );
  assert.equal(started.attribution, STUDID_ATTRIBUTION);
  assert.equal('secretToken' in started, false, 'secretToken must never be sent to frontend');

  // 2. Ownership enforcement: another user cannot inspect userA's verificationId
  await assert.rejects(
    () => service.getStatus(userB.id, studidVerificationId),
    (err) => err.getStatus() === 403 && err.errorCode === 'FORBIDDEN',
  );

  // 3. Tampered callback state must be rejected with 403
  await assert.rejects(
    () =>
      service.handleCallback({
        verificationId: studidVerificationId,
        state: '0'.repeat(48),
      }),
    (err) => err.getStatus() === 403 && err.errorCode === 'FORBIDDEN',
  );

  // 4. Valid callback verifies student & transitions userA to onboarding
  const callbackResult = await service.handleCallback({
    verificationId: studidVerificationId,
    state: capturedState,
  });
  assert.equal(callbackResult.targetPlatform, 'ios');
  assert.equal(callbackResult.payload.verificationStatus, 'verified');
  assert.equal(callbackResult.payload.is_student_verified, true);
  assert.equal(
    callbackResult.payload.university_name,
    'Istanbul Technical University',
  );

  // 5. Replay protection: repeating the exact same callback must fail with 409 CONFLICT
  await assert.rejects(
    () =>
      service.handleCallback({
        verificationId: studidVerificationId,
        state: capturedState,
      }),
    (err) => err.getStatus() === 409 && err.errorCode === 'CONFLICT',
  );

  // 6. Encrypted secretToken is wiped to NULL immediately after completion
  const completedSession = db.state.studidVerifications.get(studidVerificationId);
  assert.equal(completedSession.secret_token_encrypted, null);

  // 7. Verify core.users updated & getStatus returns onboarding authState
  const updatedUserA = db.state.users.get(userA.id);
  assert.equal(updatedUserA.is_student_verified, true);
  assert.equal(updatedUserA.account_status, 'onboarding');
  assert.ok(updatedUserA.verified_at instanceof Date);

  const statusAfter = await service.getStatus(userA.id, studidVerificationId);
  assert.equal(statusAfter.is_student_verified, true);
  assert.equal(statusAfter.authState.status, 'onboarding');
  assert.equal(
    statusAfter.authState.user.homeUniversityName,
    'Istanbul Technical University',
  );

  // 8. Verify anonymized analytics.verification_metrics (zero PII)
  assert.deepEqual(
    db.state.verificationMetrics.map((m) => m.outcome),
    ['initiated', 'verified'],
  );
  for (const metric of db.state.verificationMetrics) {
    assert.equal('user_id' in metric, false);
    assert.equal('email' in metric, false);
  }
});

test('Studid rejects test=true sessions, non-student affiliations, and expired sessions, while mapping unknown eduGAIN entityIds deterministically', async () => {
  const userTest = makeSeedUser({ email: 'test@dfn.de' });
  const userStaff = makeSeedUser({ email: 'staff@charles.cz' });
  const userIuEmptyAff = makeSeedUser({ email: 'omercelik24@ogr.iu.edu.tr' });
  const userExpired = makeSeedUser({ email: 'late@univie.ac.at' });
  const db = createStudidMockDb([userTest, userStaff, userIuEmptyAff, userExpired]);
  const config = createTestConfig();

  const sessionsByVerificationId = new Map();
  const statesByVerificationId = new Map();

  const mockStudidFetch = async (url, init = {}) => {
    if (url.endsWith('/v2/auth/verification') && init.method === 'POST') {
      const body = JSON.parse(init.body);
      const id = randomUUID();
      statesByVerificationId.set(id, new URL(body.redirectUrl).searchParams.get('state'));
      return jsonResponse(201, { id, link: `https://app.studid.io/verify/${id}` });
    }

    const match = /\/v2\/auth\/verification\/([^/]+)$/.exec(url);
    if (match) {
      const id = match[1];
      return jsonResponse(200, {
        id,
        created: new Date().toISOString(),
        session: sessionsByVerificationId.get(id),
      });
    }

    return jsonResponse(404, { error: 'not_found' });
  };

  const service = new StudidVerificationService(
    config,
    new AuthRepository(db),
    new OnboardingRepository(db),
    new StudidProxyClient(config, mockStudidFetch),
    new StudidSecretCryptoService(config),
  );

  // Case A: test === true MUST be rejected even if affiliations has 'student'
  const startTest = await service.start(userTest.id, { platform: 'web' });
  sessionsByVerificationId.set(startTest.verificationId, {
    authIdentifier: 'test-123',
    authIdentifierType: 'pairwise-id',
    entityId: 'https://test-idp.dfn.de/idp/shibboleth',
    affiliations: ['student'],
    test: true,
  });
  const resTest = await service.handleCallback({
    verificationId: startTest.verificationId,
    state: statesByVerificationId.get(startTest.verificationId),
  });
  assert.equal(resTest.payload.verificationStatus, 'rejected_test_session');
  assert.equal(resTest.payload.is_student_verified, false);
  assert.equal(db.state.users.get(userTest.id).is_student_verified, false);

  // Case B: affiliations without 'student' (e.g. ['faculty', 'staff']) MUST be rejected
  const startStaff = await service.start(userStaff.id, { platform: 'android' });
  const customEntity = 'https://idp.unknown-edugain-uni.eu/idp/shibboleth';
  sessionsByVerificationId.set(startStaff.verificationId, {
    authIdentifier: null,
    authIdentifierType: null,
    entityId: customEntity,
    affiliations: ['faculty', 'staff', 'member'],
    test: false,
  });
  const resStaff = await service.handleCallback({
    verificationId: startStaff.verificationId,
    state: statesByVerificationId.get(startStaff.verificationId),
  });
  assert.equal(resStaff.payload.verificationStatus, 'rejected_not_student');
  assert.equal(resStaff.payload.is_student_verified, false);
  assert.equal(db.state.users.get(userStaff.id).is_student_verified, false);

  // Deterministic entityId -> university_id consistency check
  const derivedA = deriveDeterministicUniversityId(customEntity);
  const derivedB = deriveDeterministicUniversityId(customEntity);
  assert.equal(derivedA, derivedB);
  assert.equal(
    db.state.universityEntitiesByEntityId.get(customEntity).university_id,
    derivedA,
  );

  // Case C: Empty affiliations [] on live IdP (non-R&S attribute withholding, e.g. YETKIM Istanbul University) succeeds
  const startIu = await service.start(userIuEmptyAff.id, { platform: 'web' });
  sessionsByVerificationId.set(startIu.verificationId, {
    authIdentifier: null,
    authIdentifierType: null,
    entityId: 'https://myacademicid.istanbul.edu.tr/idp/shibboleth',
    affiliations: [],
    test: false,
  });
  const resIu = await service.handleCallback({
    verificationId: startIu.verificationId,
    state: statesByVerificationId.get(startIu.verificationId),
  });
  assert.equal(resIu.payload.verificationStatus, 'verified');
  assert.equal(resIu.payload.is_student_verified, true);
  assert.equal(db.state.users.get(userIuEmptyAff.id).is_student_verified, true);

  // Case D: Expired session check
  const startExp = await service.start(userExpired.id, { platform: 'web' });
  const storedExp = db.state.studidVerifications.get(startExp.verificationId);
  storedExp.expires_at = new Date(Date.now() - 1000);
  const resExp = await service.handleCallback({
    verificationId: startExp.verificationId,
    state: statesByVerificationId.get(startExp.verificationId),
  });
  assert.equal(resExp.payload.verificationStatus, 'expired');
  assert.equal(storedExp.secret_token_encrypted, null);
});

test('Studid proxy handles upstream downtime (503) and rate limiting (429) gracefully', async () => {
  const user = makeSeedUser();
  const db = createStudidMockDb([user]);
  const config = createTestConfig();

  const service503 = new StudidVerificationService(
    config,
    new AuthRepository(db),
    new OnboardingRepository(db),
    new StudidProxyClient(config, async () => new Response('Unavailable', { status: 503 })),
    new StudidSecretCryptoService(config),
  );

  await assert.rejects(
    () => service503.start(user.id, { platform: 'web' }),
    (err) => err.getStatus() === 503 && err.errorCode === 'INTERNAL_ERROR',
  );

  const service429 = new StudidVerificationService(
    config,
    new AuthRepository(db),
    new OnboardingRepository(db),
    new StudidProxyClient(config, async () => new Response('Rate limited', { status: 429 })),
    new StudidSecretCryptoService(config),
  );

  await assert.rejects(
    () => service429.start(user.id, { platform: 'web' }),
    (err) => err.getStatus() === 429 && err.errorCode === 'RATE_LIMITED',
  );
});

test('LA PDF parser extracts Receiving Institution in-memory and IMMEDIATELY destroys PDF buffer', async () => {
  const fakePdfBuffer = Buffer.from(
    '%PDF-1.7\nErasmus+ Learning Agreement\nReceiving Institution: Technical University of Munich\n',
    'utf8',
  );

  const parser = new LaPdfParserService({
    async extractText(buf) {
      return buf.toString('utf8');
    },
  });

  const result = await parser.parseAndDestroy(fakePdfBuffer, 'application/pdf');

  assert.equal(result.parsedSuccessfully, true);
  assert.equal(result.pdfDestroyed, true);
  assert.equal(result.candidates[0].name, 'Technical University of Munich');
  assert.equal(result.candidates[0].city, 'Munich');
  assert.equal(result.candidates[0].confidence, 'high');
  assert.equal(fakePdfBuffer.every((byte) => byte === 0), true);
});

test('LA PDF parser falls back gracefully on parse failure and still destroys buffer', async () => {
  const corruptPdf = Buffer.from('%PDF-1.7\ncorrupt-stream-bytes', 'utf8');

  const parser = new LaPdfParserService({
    async extractText() {
      throw new Error('Corrupt XRef table');
    },
  });

  const result = await parser.parseAndDestroy(corruptPdf, 'application/pdf');
  assert.equal(result.parsedSuccessfully, false);
  assert.equal(result.pdfDestroyed, true);
  assert.deepEqual(result.candidates, []);
  assert.ok(result.fallbackReason.length > 0);
  assert.equal(corruptPdf.every((byte) => byte === 0), true);
});

test('OnboardingService persists role selection and confirms or defers Learning Agreement host university', async () => {
  const user = makeSeedUser({
    is_student_verified: true,
    university_id: '11111111-1111-4111-8111-111111111101',
    verified_at: new Date(),
    account_status: 'onboarding',
  });
  const db = createStudidMockDb([user]);
  const service = new OnboardingService(
    new AuthRepository(db),
    new OnboardingRepository(db),
    new LaPdfParserService({ async extractText() { return ''; } }),
  );

  const roleRes = await service.updateRole(user.id, { role: 'local_buddy' });
  assert.equal(roleRes.role, 'local_buddy');
  assert.equal(db.state.users.get(user.id).role, 'local_buddy');

  await service.updateRole(user.id, { role: 'incoming' });

  // Phase 13: Learning Agreement is mandatory for incoming students (defer rejected).
  await assert.rejects(
    () =>
      service.confirmLearningAgreement(user.id, {
        action: 'defer',
      }),
    (err) => err.getStatus() === 400 && err.errorCode === 'VALIDATION_ERROR',
  );

  const confirmed = await service.confirmLearningAgreement(user.id, {
    action: 'confirm',
    hostUniversityId: '11111111-1111-4111-8111-111111111102',
    hostUniversityName: 'Technical University of Munich',
    hostCity: 'Munich',
  });
  assert.equal(confirmed.learningAgreementStatus, 'confirmed');
  assert.equal(confirmed.hostUniversityName, 'Technical University of Munich');
  assert.equal(confirmed.authState.status, 'onboarding');
});
