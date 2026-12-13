const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const { apiEnvironment } = require('../packages/config/dist/index.js');
const shared = require('../packages/shared/dist/index.js');
const { PhoneEncryptionService } = require('../apps/api/dist/security/phone-crypto.js');
const { SafetyRepository } = require('../apps/api/dist/db/repositories/safety.repository.js');
const {
  REPORT_FLAG_THRESHOLD,
  SafetyService,
  mapSafetyCategoryToReportReason,
} = require('../apps/api/dist/modules/safety/safety.service.js');

function loadTranspiledTs(filePath, extraRequires = {}) {
  const source = readFileSync(filePath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const moduleObj = { exports: {} };
  const customRequire = (specifier) => {
    if (specifier === '@erasmus/shared') return shared;
    if (specifier in extraRequires) return extraRequires[specifier];
    return require(specifier);
  };

  const fn = new Function('require', 'module', 'exports', transpiled.outputText);
  fn(customRequire, moduleObj, moduleObj.exports);
  return moduleObj.exports;
}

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
    SAFETY_ALERT_EMAIL: 'safety-team@erasmusa.app',
  });
}

function createSafetyHarness({ supportsBlockedEnum = true } = {}) {
  const config = createTestConfig();
  const phoneCrypto = new PhoneEncryptionService(config);

  const incomingId = randomUUID();
  const localId = randomUUID();
  const outsiderId = randomUUID();
  const matchId = randomUUID();

  const matches = new Map();
  const reports = [];
  const flags = [];
  const sosAlerts = [];
  const analyticsEvents = [];
  const sentSosEmails = [];

  matches.set(matchId, {
    id: matchId,
    match_request_id: randomUUID(),
    incoming_user_id: incomingId,
    local_buddy_user_id: localId,
    status: 'accepted_mutual',
    incoming_decision: 'accept',
    incoming_decided_at: new Date(),
    local_buddy_decision: 'accept',
    local_buddy_decided_at: new Date(),
    rounded_distance_km: 3,
    matched_at: new Date(),
    ended_at: null,
    ended_by_user_id: null,
    proposal_expires_at: new Date(Date.now() + 86_400_000),
    created_at: new Date(),
    updated_at: new Date(),
  });

  const contacts = new Map([
    [
      incomingId,
      {
        user_id: incomingId,
        email: 'elif.kaya@itu.edu.tr',
        role: 'incoming',
        first_name: 'Elif',
        last_name: 'Kaya',
        home_city: 'Istanbul',
        host_city: 'Munich',
        approximate_district: 'Maxvorstadt',
        home_phone_encrypted: phoneCrypto.encryptPhone('+905321234567', incomingId),
        secondary_emergency_phone_encrypted: phoneCrypto.encryptPhone(
          '+4915123456789',
          incomingId,
        ),
      },
    ],
    [
      localId,
      {
        user_id: localId,
        email: 'lukas.weber@tum.de',
        role: 'local_buddy',
        first_name: 'Lukas',
        last_name: 'Weber',
        home_city: 'Munich',
        host_city: null,
        approximate_district: 'Schwabing',
        home_phone_encrypted: phoneCrypto.encryptPhone('+491709876543', localId),
        secondary_emergency_phone_encrypted: null,
      },
    ],
  ]);

  const db = {
    async withTransaction(work) {
      return work(db);
    },
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.includes('FROM core.matches WHERE id = $1')) {
        const found = matches.get(params[0]);
        return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('INSERT INTO moderation.user_reports')) {
        const [reporterUserId, reportedUserId, mId, reason, details] = params;
        const now = new Date();
        const row = {
          id: randomUUID(),
          reporter_user_id: reporterUserId,
          reported_user_id: reportedUserId,
          match_id: mId,
          reason,
          details,
          status: 'open',
          created_at: now,
          updated_at: now,
        };
        reports.push(row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.includes('FROM moderation.user_reports WHERE reported_user_id = $1')) {
        const count = reports.filter(
          (r) =>
            r.reported_user_id === params[0] &&
            (r.status === 'open' || r.status === 'in_review'),
        ).length;
        return { rows: [{ total: count }], rowCount: 1 };
      }

      if (
        normalized.includes('FROM moderation.user_flags') &&
        normalized.includes('WHERE user_id = $1 AND flag_type = $2 AND status = \'active\'')
      ) {
        const found = flags.find(
          (f) =>
            f.user_id === params[0] &&
            f.flag_type === params[1] &&
            f.status === 'active',
        );
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (
        normalized.includes('FROM moderation.user_flags') &&
        normalized.includes('WHERE flagged_by_user_id = $1 AND user_id = $2')
      ) {
        const found = flags.find(
          (f) =>
            f.flagged_by_user_id === params[0] &&
            f.user_id === params[1] &&
            f.flag_type === 'user_block' &&
            f.status === 'active',
        );
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('INSERT INTO moderation.user_flags')) {
        const [userId, flaggedByUserId, flagType, severity, reason] = params;
        const row = {
          id: randomUUID(),
          user_id: userId,
          flagged_by_user_id: flaggedByUserId,
          flag_type: flagType,
          severity,
          status: 'active',
          reason,
          created_at: new Date(),
        };
        flags.push(row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('UPDATE moderation.user_flags')) {
        const [flagId, severity, reason] = params;
        const found = flags.find((f) => f.id === flagId);
        if (found) {
          found.severity = severity;
          found.reason = reason;
        }
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.includes('FROM pg_type t')) {
        const labels = supportsBlockedEnum
          ? [
              'proposed',
              'accepted_by_incoming',
              'accepted_by_local',
              'accepted_mutual',
              'declined',
              'expired',
              'unmatched',
              'blocked',
            ]
          : [
              'proposed',
              'accepted_by_incoming',
              'accepted_by_local',
              'accepted_mutual',
              'declined',
              'expired',
              'unmatched',
            ];
        return { rows: [{ labels }], rowCount: 1 };
      }

      if (normalized.startsWith('UPDATE core.matches SET status = $4')) {
        const [userA, userB, endedBy, targetStatus] = params;
        const endedRows = [];
        for (const m of matches.values()) {
          const isPair =
            (m.incoming_user_id === userA && m.local_buddy_user_id === userB) ||
            (m.incoming_user_id === userB && m.local_buddy_user_id === userA);
          if (isPair) {
            m.status = targetStatus;
            m.ended_at = m.ended_at ?? new Date();
            m.ended_by_user_id = m.ended_by_user_id ?? endedBy;
            m.updated_at = new Date();
            endedRows.push({ ended_at: m.ended_at });
          }
        }
        return { rows: endedRows, rowCount: endedRows.length };
      }

      if (normalized.includes('FROM core.users u INNER JOIN core.user_profiles p')) {
        const found = contacts.get(params[0]);
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('INSERT INTO moderation.sos_alerts')) {
        const [triggeredBy, mId, city, district, note] = params;
        const row = {
          id: randomUUID(),
          triggered_by_user_id: triggeredBy,
          match_id: mId,
          approximate_city: city,
          approximate_district: district,
          note,
          status: 'active',
          created_at: new Date(),
        };
        sosAlerts.push(row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('INSERT INTO analytics.match_events')) {
        analyticsEvents.push({
          eventType: 'match_unmatched',
          hostCity: params[0],
          hostUniversityId: params[1],
          roundedDistanceKm: params[2],
        });
        return { rows: [], rowCount: 1 };
      }

      throw new Error(`Unhandled SQL in Phase 7 harness: ${normalized}`);
    },
  };

  const mailer = {
    async sendSosSafetyAlert(payload) {
      sentSosEmails.push(payload);
      return { delivered: true, transport: 'smtp' };
    },
  };

  const repo = new SafetyRepository(db);
  const service = new SafetyService(repo, phoneCrypto, mailer);

  return {
    incomingId,
    localId,
    outsiderId,
    matchId,
    matches,
    reports,
    flags,
    sosAlerts,
    analyticsEvents,
    sentSosEmails,
    service,
  };
}

test('Zod safety schemas validate report categories, unmatch-block, and paired SOS coordinates', () => {
  const validReport = shared.CreateSafetyReportRequestSchema.safeParse({
    reported_user_id: randomUUID(),
    match_id: randomUUID(),
    category: 'fake_profile',
    details: '  Used someone else campus photo  ',
  });
  assert.equal(validReport.success, true);
  assert.equal(validReport.data.details, 'Used someone else campus photo');

  const invalidCategory = shared.CreateSafetyReportRequestSchema.safeParse({
    reported_user_id: randomUUID(),
    match_id: randomUUID(),
    category: 'invalid_reason',
  });
  assert.equal(invalidCategory.success, false);

  // SOS lat without lng must fail validation
  const halfCoords = shared.TriggerSosRequestSchema.safeParse({
    match_id: randomUUID(),
    lat: 48.1497,
  });
  assert.equal(halfCoords.success, false);

  // SOS without coordinates succeeds (foreground GPS is optional)
  const noCoords = shared.TriggerSosRequestSchema.safeParse({
    match_id: randomUUID(),
  });
  assert.equal(noCoords.success, true);
});

test('POST /safety/report inserts into moderation.user_reports, enforces IDOR, and creates moderation.user_flags at threshold', async () => {
  const h = createSafetyHarness();

  assert.equal(mapSafetyCategoryToReportReason('fake_profile'), 'impersonation');
  assert.equal(mapSafetyCategoryToReportReason('unsafe_behavior'), 'safety_threat');

  // Outsider IDOR attempt rejected with 403
  await assert.rejects(
    () =>
      h.service.submitReport(h.outsiderId, {
        reported_user_id: h.localId,
        match_id: h.matchId,
        category: 'spam',
      }),
    (err) => err && err.status === 403,
  );

  // Self-report rejected with 400
  await assert.rejects(
    () =>
      h.service.submitReport(h.incomingId, {
        reported_user_id: h.incomingId,
        match_id: h.matchId,
        category: 'spam',
      }),
    (err) => err && err.status === 400,
  );

  // Reports 1 and 2 stay below threshold (3) for non-safety-threat categories
  for (let i = 1; i < REPORT_FLAG_THRESHOLD; i += 1) {
    const res = await h.service.submitReport(h.incomingId, {
      reported_user_id: h.localId,
      match_id: h.matchId,
      category: 'spam',
      details: `Spam report ${i}`,
    });
    assert.equal(res.thresholdFlagged, false);
  }
  assert.equal(h.flags.length, 0);

  // Report 3 reaches REPORT_FLAG_THRESHOLD -> creates active automated_abuse flag
  const thresholdRes = await h.service.submitReport(h.incomingId, {
    reported_user_id: h.localId,
    match_id: h.matchId,
    category: 'harassment',
    details: 'Repeated unwanted messages',
  });
  assert.equal(thresholdRes.thresholdFlagged, true);
  assert.equal(h.reports.length, 3);
  assert.equal(h.flags.length, 1);
  assert.equal(h.flags[0].flag_type, 'automated_abuse');
  assert.equal(h.flags[0].severity, 'high');
  assert.equal(h.flags[0].user_id, h.localId);

  // Unsafe behavior creates immediate safety_watch flag even on first report
  const unsafeRes = await h.service.submitReport(h.localId, {
    reported_user_id: h.incomingId,
    match_id: h.matchId,
    category: 'unsafe_behavior',
  });
  assert.equal(unsafeRes.thresholdFlagged, true);
  assert.ok(
    h.flags.some(
      (f) => f.user_id === h.incomingId && f.flag_type === 'safety_watch',
    ),
  );
});

test('POST /safety/unmatch-block enforces 403 IDOR check, sets core.matches.status = blocked, and records permanent user_block flag', async () => {
  const h = createSafetyHarness({ supportsBlockedEnum: true });

  // Non-participant cannot unmatch/block (403)
  await assert.rejects(
    () =>
      h.service.unmatchAndBlock(h.outsiderId, {
        match_id: h.matchId,
      }),
    (err) => err && err.status === 403,
  );

  // Participant cannot pass an unrelated blocked_user_id (403)
  await assert.rejects(
    () =>
      h.service.unmatchAndBlock(h.incomingId, {
        match_id: h.matchId,
        blocked_user_id: h.outsiderId,
      }),
    (err) => err && err.status === 403,
  );

  const res = await h.service.unmatchAndBlock(h.incomingId, {
    match_id: h.matchId,
  });

  assert.equal(res.blocked, true);
  assert.equal(res.matchId, h.matchId);
  assert.equal(res.blockedUserId, h.localId);

  const updatedMatch = h.matches.get(h.matchId);
  assert.equal(updatedMatch.status, 'blocked');
  assert.equal(updatedMatch.ended_by_user_id, h.incomingId);
  assert.ok(updatedMatch.ended_at instanceof Date);

  const blockFlag = h.flags.find((f) => f.flag_type === 'user_block');
  assert.ok(blockFlag);
  assert.equal(blockFlag.flagged_by_user_id, h.incomingId);
  assert.equal(blockFlag.user_id, h.localId);
  assert.equal(blockFlag.status, 'active');
  assert.equal(h.analyticsEvents.length, 1);
});

test('POST /safety/sos logs moderation.sos_alerts, decrypts emergency phones server-side for SMTP, and never exposes PII in response', async () => {
  const h = createSafetyHarness();

  await assert.rejects(
    () =>
      h.service.triggerSos(h.outsiderId, {
        match_id: h.matchId,
      }),
    (err) => err && err.status === 403,
  );

  const sosRes = await h.service.triggerSos(h.incomingId, {
    match_id: h.matchId,
    lat: 48.14972,
    lng: 11.56789,
    note: 'At campus north gate',
  });

  assert.equal(sosRes.status, 'active');
  assert.equal(sosRes.alertDispatched, true);

  // Response must NEVER expose decrypted phone numbers or coordinates
  const serializedResponse = JSON.stringify(sosRes);
  assert.equal(serializedResponse.includes('+905321234567'), false);
  assert.equal(serializedResponse.includes('+4915123456789'), false);
  assert.equal(serializedResponse.includes('48.14972'), false);

  // Verify moderation.sos_alerts row persisted
  assert.equal(h.sosAlerts.length, 1);
  assert.equal(h.sosAlerts[0].triggered_by_user_id, h.incomingId);
  assert.equal(h.sosAlerts[0].match_id, h.matchId);
  assert.equal(h.sosAlerts[0].approximate_city, 'Munich');
  assert.equal(h.sosAlerts[0].approximate_district, 'Maxvorstadt');
  assert.ok(h.sosAlerts[0].note.includes('48.14972, 11.56789'));

  // Verify SMTP safety alert received decrypted emergency phones server-side
  assert.equal(h.sentSosEmails.length, 1);
  assert.equal(h.sentSosEmails[0].primaryEmergencyPhone, '+905321234567');
  assert.equal(h.sentSosEmails[0].secondaryEmergencyPhone, '+4915123456789');
  assert.equal(h.sentSosEmails[0].coordinatesLabel, '48.14972, 11.56789');
  assert.equal(h.sentSosEmails[0].peerUserId, h.localId);
});

test('Mobile chatCacheStore immediately purges blocked user profile, match entry, overview, and chat messages', () => {
  const zustand = require('../apps/mobile/node_modules/zustand');
  const { createChatCacheStore } = loadTranspiledTs(
    resolve(__dirname, '../apps/mobile/src/store/chatCacheStore.ts'),
    { zustand },
  );

  const store = createChatCacheStore();
  const blockedMatchId = randomUUID();
  const keptMatchId = randomUUID();
  const blockedPeerId = randomUUID();
  const keptPeerId = randomUUID();
  const selfId = randomUUID();

  const makeCard = (matchId, peerUserId, displayName) => ({
    matchId,
    peerUserId,
    peerRole: 'local_buddy',
    displayName,
    nameDisplayMode: 'first',
    universityName: 'Technical University of Munich',
    degreeLevel: 'bachelor',
    isStudentVerified: true,
    approximateLocation: {
      city: 'Munich',
      districtOrCampus: 'Maxvorstadt',
      roundedDistanceKm: 2,
    },
    goals: ['city_tour'],
    avatarUrl: null,
    status: 'accepted_mutual',
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  });

  const blockedCard = makeCard(blockedMatchId, blockedPeerId, 'Lukas');
  const keptCard = makeCard(keptMatchId, keptPeerId, 'Clara');

  store.getState().setMatchesList([
    {
      match: blockedCard,
      lastMessagePreview: 'See you at Mensa',
      lastMessageAt: new Date().toISOString(),
      unreadCount: 1,
    },
    {
      match: keptCard,
      lastMessagePreview: 'Welcome to Munich!',
      lastMessageAt: new Date().toISOString(),
      unreadCount: 0,
    },
  ]);

  store.getState().setOverview({
    state: 'accepted_mutual',
    targetCity: 'Munich',
    targetUniversityName: 'Technical University of Munich',
    activeRequest: null,
    activeMatch: blockedCard,
  });

  store.getState().setThreadPage(blockedMatchId, {
    messages: [
      {
        id: randomUUID(),
        matchId: blockedMatchId,
        senderUserId: blockedPeerId,
        messageType: 'text',
        body: 'Hello there',
        sharedLocation: null,
        readAt: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: randomUUID(),
        matchId: blockedMatchId,
        senderUserId: selfId,
        messageType: 'text',
        body: 'Hi!',
        sharedLocation: null,
        readAt: null,
        createdAt: new Date().toISOString(),
      },
    ],
    nextCursor: null,
    hasMore: false,
  });

  store.getState().setThreadPage(keptMatchId, {
    messages: [
      {
        id: randomUUID(),
        matchId: keptMatchId,
        senderUserId: keptPeerId,
        messageType: 'text',
        body: 'Welcome to Munich!',
        sharedLocation: null,
        readAt: null,
        createdAt: new Date().toISOString(),
      },
    ],
    nextCursor: null,
    hasMore: false,
  });

  // Trigger instant client-side cache purge
  store.getState().purgeBlockedUserAndMatch({
    matchId: blockedMatchId,
    blockedUserId: blockedPeerId,
  });

  const after = store.getState();
  assert.equal(after.matchesList.length, 1);
  assert.equal(after.matchesList[0].match.matchId, keptMatchId);
  assert.equal(after.peerProfilesByUserId[blockedPeerId], undefined);
  assert.ok(after.peerProfilesByUserId[keptPeerId]);
  assert.equal(after.threadsByMatchId[blockedMatchId], undefined);
  assert.equal(after.threadsByMatchId[keptMatchId].messages.length, 1);
  assert.equal(after.overview.state, 'idle');
  assert.equal(after.overview.activeMatch, null);

  // Even if a stale listMatches response arrives later, blocked user stays filtered out
  store.getState().setMatchesList([
    {
      match: blockedCard,
      lastMessagePreview: 'Stale',
      lastMessageAt: null,
      unreadCount: 0,
    },
    {
      match: keptCard,
      lastMessagePreview: 'Welcome to Munich!',
      lastMessageAt: null,
      unreadCount: 0,
    },
  ]);
  assert.equal(store.getState().matchesList.length, 1);
  assert.equal(store.getState().matchesList[0].match.peerUserId, keptPeerId);
});
