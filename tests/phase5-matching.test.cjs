const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const {
  MatchingService,
  formatPrivacyDisplayName,
  scoreAndRankCandidate,
} = require('../apps/api/dist/modules/matching/matching.service.js');
const {
  PushNotificationsService,
} = require('../apps/api/dist/modules/notifications/notifications.service.js');

function createCandidate(overrides = {}) {
  return {
    user_id: randomUUID(),
    email: 'student@itu.edu.tr',
    role: 'incoming',
    is_student_verified: true,
    first_name: 'Ayşe',
    last_name: 'Yılmaz',
    name_display_mode: 'full',
    degree_level: 'bachelor',
    home_university_id: randomUUID(),
    home_university_name: 'Istanbul Technical University',
    host_university_id: randomUUID(),
    host_university_name: 'Technical University of Munich',
    home_city: 'Istanbul',
    host_city: 'Munich',
    approximate_district: 'Maxvorstadt',
    goals: ['city_tour', 'campus', 'social'],
    avatar_storage_key: null,
    is_available_for_matching: true,
    ...overrides,
  };
}

function createInMemoryMatchingHarness() {
  const candidates = new Map();
  const requests = new Map();
  const matches = new Map();
  const pushTokens = new Map();
  const matchEvents = [];
  const bannedUsers = new Set();
  const blockedPairs = new Set(); // `${a}:${b}`
  const sentEmails = [];
  const sentPushes = [];

  const pairKey = (a, b) => [a, b].sort().join(':');

  const repo = {
    async withTransaction(work) {
      return work({});
    },
    async findCandidateProfileByUserId(userId) {
      return candidates.get(userId) ?? null;
    },
    async findActiveSearchingRequestForUser(userId) {
      const now = Date.now();
      for (const req of requests.values()) {
        if (
          req.incoming_user_id === userId &&
          req.status === 'searching' &&
          req.expires_at.getTime() > now
        ) {
          return req;
        }
      }
      return null;
    },
    async createMatchRequest(userId, hostCity, hostUniversityId, preferredGoals) {
      const now = new Date();
      const row = {
        id: randomUUID(),
        incoming_user_id: userId,
        host_city: hostCity,
        host_university_id: hostUniversityId ?? null,
        preferred_goals: [...(preferredGoals ?? [])],
        status: 'searching',
        expires_at: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        last_evaluated_at: null,
        created_at: now,
        updated_at: now,
      };
      requests.set(row.id, row);
      return row;
    },
    async markMatchRequestStatus(requestId, status) {
      const req = requests.get(requestId);
      if (req) {
        req.status = status;
        req.updated_at = new Date();
      }
    },
    async touchMatchRequestEvaluated(requestId) {
      const req = requests.get(requestId);
      if (req) {
        req.last_evaluated_at = new Date();
      }
    },
    async findLiveMatchForUser(userId) {
      for (const m of matches.values()) {
        if (
          (m.incoming_user_id === userId || m.local_buddy_user_id === userId) &&
          ['proposed', 'incoming_accepted', 'local_accepted', 'accepted_mutual'].includes(
            m.status,
          )
        ) {
          return m;
        }
      }
      return null;
    },
    async findMatchByIdForUpdate(matchId) {
      return matches.get(matchId) ?? null;
    },
    async findEligibleLocalBuddies(incomingUserId, hostCity) {
      const results = [];
      for (const c of candidates.values()) {
        if (c.user_id === incomingUserId) continue;
        if (c.role !== 'local_buddy') continue;
        if (!c.is_student_verified || !c.is_available_for_matching) continue;
        if (c.home_city.toLowerCase() !== hostCity.toLowerCase()) continue;
        if (bannedUsers.has(c.user_id)) continue;
        if (blockedPairs.has(pairKey(incomingUserId, c.user_id))) continue;

        let alreadyMatched = false;
        for (const m of matches.values()) {
          if (
            m.incoming_user_id === incomingUserId &&
            m.local_buddy_user_id === c.user_id
          ) {
            alreadyMatched = true;
            break;
          }
        }
        if (alreadyMatched) continue;
        results.push(c);
      }
      return results;
    },
    async createProposedMatch(input) {
      const now = new Date();
      const row = {
        id: randomUUID(),
        incoming_user_id: input.incomingUserId,
        local_buddy_user_id: input.localBuddyUserId,
        match_request_id: input.matchRequestId,
        rounded_distance_km: input.roundedDistanceKm,
        status: 'proposed',
        incoming_decision: null,
        incoming_decided_at: null,
        local_buddy_decision: null,
        local_buddy_decided_at: null,
        matched_at: null,
        ended_at: null,
        ended_by_user_id: null,
        proposal_expires_at: new Date(now.getTime() + 48 * 60 * 60 * 1000),
        created_at: now,
        updated_at: now,
      };
      matches.set(row.id, row);
      return row;
    },
    async updateMatchDecision(input) {
      const m = matches.get(input.matchId);
      if (!m) return null;
      m.status = input.status;
      m.incoming_decision = input.incomingDecision;
      m.incoming_decided_at = input.incomingDecidedAt;
      m.local_buddy_decision = input.localBuddyDecision;
      m.local_buddy_decided_at = input.localBuddyDecidedAt;
      m.matched_at = input.matchedAt;
      m.updated_at = new Date();
      return m;
    },
    async findSearchingRequestsForSweep(limit = 100) {
      const now = Date.now();
      return [...requests.values()]
        .filter((r) => r.status === 'searching' && r.expires_at.getTime() > now)
        .slice(0, limit);
    },
    async expireStaleSearchingRequests() {
      const now = Date.now();
      const expired = [];
      for (const r of requests.values()) {
        if (r.status === 'searching' && r.expires_at.getTime() <= now) {
          r.status = 'expired';
          expired.push({
            ...r,
            incoming_user_id: r.incoming_user_id ?? r.user_id,
          });
        }
      }
      return expired;
    },
    async setBuddyAvailability(userId, isAvailable) {
      const c = candidates.get(userId);
      if (c) c.is_available_for_matching = isAvailable;
    },
    async upsertPushToken(userId, expoPushToken, platform, deviceId) {
      const row = {
        id: randomUUID(),
        user_id: userId,
        expo_push_token: expoPushToken,
        platform,
        device_id: deviceId,
        is_active: true,
      };
      pushTokens.set(`${userId}:${deviceId}`, row);
      return row;
    },
    async findActivePushTokensForUsers(userIds) {
      const set = new Set(userIds);
      return [...pushTokens.values()].filter((t) => t.is_active && set.has(t.user_id));
    },
    async recordMatchEvent(input) {
      matchEvents.push(input);
    },
  };

  const mailer = {
    async sendMatchFoundNotification(payload) {
      sentEmails.push(payload);
    },
  };

  const fetchMock = async (url, init) => {
    sentPushes.push({ url, body: JSON.parse(String(init?.body ?? '[]')) });
    return new Response(JSON.stringify({ data: [{ status: 'ok' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const notifications = new PushNotificationsService(repo, mailer, fetchMock);
  const service = new MatchingService(repo, notifications);

  return {
    candidates,
    requests,
    matches,
    matchEvents,
    bannedUsers,
    blockedPairs,
    pairKey,
    sentEmails,
    sentPushes,
    notifications,
    service,
  };
}

test('formatPrivacyDisplayName formats full, first, and initials strictly', () => {
  assert.equal(formatPrivacyDisplayName('Ayşe', 'Yılmaz', 'full'), 'Ayşe Yılmaz');
  assert.equal(formatPrivacyDisplayName('Ayşe', 'Yılmaz', 'first'), 'Ayşe');
  assert.equal(formatPrivacyDisplayName('Ayşe', 'Yılmaz', 'initials'), 'A. Y.');
});

test('scoreAndRankCandidate prioritizes target university and shared interests without exposing coordinates', () => {
  const tumId = randomUUID();
  const lmuId = randomUUID();
  const incoming = createCandidate({
    host_city: 'Munich',
    host_university_id: tumId,
    goals: ['city_tour', 'campus'],
  });
  const buddySameUni = createCandidate({
    role: 'local_buddy',
    home_city: 'Munich',
    home_university_id: tumId,
    goals: ['city_tour', 'campus'],
    approximate_district: 'Maxvorstadt',
  });
  const buddyOtherUni = createCandidate({
    role: 'local_buddy',
    home_city: 'Munich',
    home_university_id: lmuId,
    goals: ['healthcare_info'],
    approximate_district: 'Schwabing',
  });

  const rankedSame = scoreAndRankCandidate(incoming, incoming.goals, tumId, buddySameUni);
  const rankedOther = scoreAndRankCandidate(incoming, incoming.goals, tumId, buddyOtherUni);

  assert.ok(rankedSame.score > rankedOther.score);
  assert.equal(typeof rankedSame.roundedDistanceKm, 'number');
  assert.equal('lat' in rankedSame, false);
  assert.equal('lng' in rankedSame, false);
});

test('instant match pairs incoming with eligible local buddy, hides PII, and triggers Expo push + SMTP', async () => {
  const h = createInMemoryMatchingHarness();
  const tumId = randomUUID();

  const incoming = createCandidate({
    user_id: randomUUID(),
    email: 'elena.rossi@polimi.it',
    role: 'incoming',
    first_name: 'Elena',
    last_name: 'Rossi',
    name_display_mode: 'first',
    host_city: 'Munich',
    host_university_id: tumId,
    host_university_name: 'Technical University of Munich',
    goals: ['city_tour', 'campus'],
  });

  const buddy = createCandidate({
    user_id: randomUUID(),
    email: 'lukas.weber@tum.de',
    role: 'local_buddy',
    first_name: 'Lukas',
    last_name: 'Weber',
    name_display_mode: 'initials',
    home_city: 'Munich',
    home_university_id: tumId,
    home_university_name: 'Technical University of Munich',
    approximate_district: 'Garching',
    goals: ['city_tour', 'social'],
  });

  h.candidates.set(incoming.user_id, incoming);
  h.candidates.set(buddy.user_id, buddy);

  await h.notifications.registerPushToken(incoming.user_id, {
    expoPushToken: 'ExponentPushToken[incoming-token-12345]',
    platform: 'ios',
    deviceId: 'ios-device-1',
  });
  await h.notifications.registerPushToken(buddy.user_id, {
    expoPushToken: 'ExponentPushToken[buddy-token-12345]',
    platform: 'android',
    deviceId: 'android-device-1',
  });

  const res = await h.service.requestMatch(incoming.user_id, {});
  assert.equal(res.matchedImmediately, true);
  assert.equal(res.overview.state, 'pending_accept');
  assert.ok(res.overview.activeMatch);
  assert.equal(res.overview.activeMatch.displayName, 'L. W.');
  assert.equal(res.overview.activeMatch.isStudentVerified, true);
  assert.equal(res.overview.activeMatch.approximateLocation.city, 'Munich');
  assert.equal(res.overview.activeMatch.approximateLocation.districtOrCampus, 'Garching');
  assert.deepEqual(res.overview.activeMatch.goals, ['city_tour']);

  // Verify zero raw coordinates or contact PII leak in serialized overview
  const serialized = JSON.stringify(res.overview);
  assert.equal(serialized.includes('latitude'), false);
  assert.equal(serialized.includes('longitude'), false);
  assert.equal(serialized.includes('lukas.weber@tum.de'), false);
  assert.equal(serialized.includes('Weber'), false);

  // Verify push + SMTP notifications + analytics event
  assert.equal(h.sentPushes.length, 1);
  assert.equal(h.sentPushes[0].url, 'https://exp.host/--/api/v2/push/send');
  assert.equal(h.sentPushes[0].body.length, 2);
  assert.equal(h.sentEmails.length, 2);
  assert.ok(h.matchEvents.some((e) => e.eventType === 'match_proposed'));
});

test('excludes banned and blocked users and keeps 7-day searching request when none eligible', async () => {
  const h = createInMemoryMatchingHarness();
  const incoming = createCandidate({ user_id: randomUUID(), host_city: 'Berlin' });
  const bannedBuddy = createCandidate({
    user_id: randomUUID(),
    role: 'local_buddy',
    home_city: 'Berlin',
  });
  const blockedBuddy = createCandidate({
    user_id: randomUUID(),
    role: 'local_buddy',
    home_city: 'Berlin',
  });

  h.candidates.set(incoming.user_id, incoming);
  h.candidates.set(bannedBuddy.user_id, bannedBuddy);
  h.candidates.set(blockedBuddy.user_id, blockedBuddy);
  h.bannedUsers.add(bannedBuddy.user_id);
  h.blockedPairs.add(h.pairKey(incoming.user_id, blockedBuddy.user_id));

  const res = await h.service.requestMatch(incoming.user_id, {});
  assert.equal(res.matchedImmediately, false);
  assert.equal(res.overview.state, 'searching');
  assert.ok(res.overview.activeRequest);

  const daysDiff =
    (new Date(res.overview.activeRequest.expiresAt).getTime() -
      new Date(res.overview.activeRequest.createdAt).getTime()) /
    (24 * 60 * 60 * 1000);
  assert.ok(daysDiff >= 6.99 && daysDiff <= 7.01);

  const cancelled = await h.service.cancelActiveRequest(incoming.user_id);
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.overview.state, 'idle');
});

test('mutual accept unlocks chat and decline returns overview to idle', async () => {
  const h = createInMemoryMatchingHarness();
  const incoming = createCandidate({ user_id: randomUUID(), host_city: 'Barcelona' });
  const buddy = createCandidate({
    user_id: randomUUID(),
    role: 'local_buddy',
    home_city: 'Barcelona',
  });
  h.candidates.set(incoming.user_id, incoming);
  h.candidates.set(buddy.user_id, buddy);

  const created = await h.service.requestMatch(incoming.user_id, {});
  const matchId = created.overview.activeMatch.matchId;

  const firstAccept = await h.service.decideOnMatch(incoming.user_id, matchId, {
    decision: 'accept',
  });
  assert.equal(firstAccept.chatUnlocked, false);
  assert.equal(firstAccept.status, 'accepted_by_self');

  const secondAccept = await h.service.decideOnMatch(buddy.user_id, matchId, {
    decision: 'accept',
  });
  assert.equal(secondAccept.chatUnlocked, true);
  assert.equal(secondAccept.status, 'accepted_mutual');
  assert.equal(secondAccept.overview.state, 'accepted_mutual');

  // New pair tests decline
  const incoming2 = createCandidate({ user_id: randomUUID(), host_city: 'Prague' });
  const buddy2 = createCandidate({
    user_id: randomUUID(),
    role: 'local_buddy',
    home_city: 'Prague',
  });
  h.candidates.set(incoming2.user_id, incoming2);
  h.candidates.set(buddy2.user_id, buddy2);

  const created2 = await h.service.requestMatch(incoming2.user_id, {});
  const declined = await h.service.decideOnMatch(
    buddy2.user_id,
    created2.overview.activeMatch.matchId,
    { decision: 'decline' },
  );
  assert.equal(declined.status, 'declined');
  assert.equal(declined.chatUnlocked, false);
  assert.equal(declined.overview.state, 'idle');
});

test('runScheduledSweep expires stale requests and pairs waiting users', async () => {
  const h = createInMemoryMatchingHarness();
  const incoming = createCandidate({ user_id: randomUUID(), host_city: 'Vienna' });
  h.candidates.set(incoming.user_id, incoming);

  // Incoming searches while no buddy exists yet
  const initial = await h.service.requestMatch(incoming.user_id, {});
  assert.equal(initial.matchedImmediately, false);

  // Add a stale expired request
  const staleId = randomUUID();
  h.requests.set(staleId, {
    id: staleId,
    incoming_user_id: randomUUID(),
    host_city: 'Vienna',
    host_university_id: null,
    preferred_goals: ['city_tour'],
    status: 'searching',
    expires_at: new Date(Date.now() - 60_000),
    last_evaluated_at: null,
    created_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    updated_at: new Date(),
  });

  // Now an eligible buddy joins in Vienna
  const buddy = createCandidate({
    user_id: randomUUID(),
    role: 'local_buddy',
    home_city: 'Vienna',
  });
  h.candidates.set(buddy.user_id, buddy);

  const sweep = await h.service.runScheduledSweep();
  assert.equal(sweep.expiredCount, 1);
  assert.equal(sweep.matchedCount, 1);

  const overview = await h.service.getOverview(incoming.user_id);
  assert.equal(overview.state, 'pending_accept');
  assert.equal(overview.activeMatch.peerUserId, buddy.user_id);
});
