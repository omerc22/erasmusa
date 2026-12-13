const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');

const shared = require('../packages/shared/dist/index.js');
const { RatingsRepository } = require('../apps/api/dist/db/repositories/ratings.repository.js');
const {
  RatingsService,
  decodeRatingComment,
  encodeRatingComment,
  formatSemesterLabel,
} = require('../apps/api/dist/modules/ratings/ratings.service.js');

function createRatingsHarness() {
  const localBuddyId = randomUUID();
  const incomingActiveId = randomUUID();
  const incomingCompletedId = randomUUID();
  const incomingBlockedId = randomUUID();
  const incomingReportedId = randomUUID();
  const outsiderId = randomUUID();

  const activeMatchId = randomUUID();
  const completedMatchId = randomUUID();
  const blockedMatchId = randomUUID();
  const reportedMatchId = randomUUID();
  const proposedMatchId = randomUUID();

  const now = new Date('2026-10-15T12:00:00.000Z');
  const earlier = new Date('2026-03-12T10:00:00.000Z');

  const users = new Map([
    [
      localBuddyId,
      {
        id: localBuddyId,
        role: 'local_buddy',
        account_status: 'active',
        first_name: 'Lukas',
        last_name: 'Weber',
        name_display_mode: 'first',
        home_university_name: 'Technical University of Munich',
        home_city: 'Munich',
        host_city: null,
        avatar_storage_key: null,
      },
    ],
    [
      incomingActiveId,
      {
        id: incomingActiveId,
        role: 'incoming',
        account_status: 'active',
        first_name: 'Elif',
        last_name: 'Kaya',
        name_display_mode: 'full',
        home_university_name: 'Istanbul Technical University',
        home_city: 'Istanbul',
        host_city: 'Munich',
        avatar_storage_key: 'avatars/elif.webp',
      },
    ],
    [
      incomingCompletedId,
      {
        id: incomingCompletedId,
        role: 'incoming',
        account_status: 'active',
        first_name: 'Sofia',
        last_name: 'Rossi',
        name_display_mode: 'initials',
        home_university_name: 'University of Bologna',
        home_city: 'Bologna',
        host_city: 'Munich',
        avatar_storage_key: null,
      },
    ],
    [
      incomingBlockedId,
      {
        id: incomingBlockedId,
        role: 'incoming',
        account_status: 'active',
        first_name: 'Blocked',
        last_name: 'Student',
        name_display_mode: 'full',
        home_university_name: 'Test University',
        home_city: 'Vienna',
        host_city: 'Munich',
        avatar_storage_key: null,
      },
    ],
    [
      incomingReportedId,
      {
        id: incomingReportedId,
        role: 'incoming',
        account_status: 'active',
        first_name: 'Mert',
        last_name: 'Demir',
        name_display_mode: 'first',
        home_university_name: 'Middle East Technical University',
        home_city: 'Ankara',
        host_city: 'Munich',
        avatar_storage_key: null,
      },
    ],
  ]);

  const matches = new Map([
    [
      activeMatchId,
      {
        id: activeMatchId,
        match_request_id: randomUUID(),
        incoming_user_id: incomingActiveId,
        local_buddy_user_id: localBuddyId,
        status: 'accepted_mutual',
        incoming_decision: 'accept',
        incoming_decided_at: now,
        local_buddy_decision: 'accept',
        local_buddy_decided_at: now,
        rounded_distance_km: 2,
        matched_at: now,
        ended_at: null,
        ended_by_user_id: null,
        proposal_expires_at: new Date(now.getTime() + 86_400_000),
        created_at: now,
        updated_at: now,
      },
    ],
    [
      completedMatchId,
      {
        id: completedMatchId,
        match_request_id: randomUUID(),
        incoming_user_id: incomingCompletedId,
        local_buddy_user_id: localBuddyId,
        status: 'unmatched',
        incoming_decision: 'accept',
        incoming_decided_at: earlier,
        local_buddy_decision: 'accept',
        local_buddy_decided_at: earlier,
        rounded_distance_km: 4,
        matched_at: earlier,
        ended_at: new Date('2026-06-30T10:00:00.000Z'),
        ended_by_user_id: incomingCompletedId,
        proposal_expires_at: new Date(earlier.getTime() + 86_400_000),
        created_at: earlier,
        updated_at: earlier,
      },
    ],
    [
      blockedMatchId,
      {
        id: blockedMatchId,
        match_request_id: randomUUID(),
        incoming_user_id: incomingBlockedId,
        local_buddy_user_id: localBuddyId,
        status: 'unmatched',
        incoming_decision: 'accept',
        incoming_decided_at: earlier,
        local_buddy_decision: 'accept',
        local_buddy_decided_at: earlier,
        rounded_distance_km: 3,
        matched_at: earlier,
        ended_at: now,
        ended_by_user_id: localBuddyId,
        proposal_expires_at: new Date(earlier.getTime() + 86_400_000),
        created_at: earlier,
        updated_at: now,
      },
    ],
    [
      reportedMatchId,
      {
        id: reportedMatchId,
        match_request_id: randomUUID(),
        incoming_user_id: incomingReportedId,
        local_buddy_user_id: localBuddyId,
        status: 'accepted_mutual',
        incoming_decision: 'accept',
        incoming_decided_at: earlier,
        local_buddy_decision: 'accept',
        local_buddy_decided_at: earlier,
        rounded_distance_km: 5,
        matched_at: earlier,
        ended_at: null,
        ended_by_user_id: null,
        proposal_expires_at: new Date(earlier.getTime() + 86_400_000),
        created_at: earlier,
        updated_at: earlier,
      },
    ],
    [
      proposedMatchId,
      {
        id: proposedMatchId,
        match_request_id: randomUUID(),
        incoming_user_id: incomingActiveId,
        local_buddy_user_id: localBuddyId,
        status: 'proposed',
        incoming_decision: null,
        incoming_decided_at: null,
        local_buddy_decision: null,
        local_buddy_decided_at: null,
        rounded_distance_km: 2,
        matched_at: null,
        ended_at: null,
        ended_by_user_id: null,
        proposal_expires_at: new Date(now.getTime() + 86_400_000),
        created_at: now,
        updated_at: now,
      },
    ],
  ]);

  const ratings = new Map(); // match_id -> row
  const blocks = [
    {
      flagged_by_user_id: localBuddyId,
      user_id: incomingBlockedId,
      flag_type: 'user_block',
      status: 'active',
    },
  ];
  const reports = [
    {
      reporter_user_id: localBuddyId,
      reported_user_id: incomingReportedId,
      status: 'open',
    },
  ];

  // Seed a pre-existing rating from the reported user that MUST NEVER be exposed!
  ratings.set(reportedMatchId, {
    id: randomUUID(),
    match_id: reportedMatchId,
    rater_user_id: incomingReportedId,
    rated_buddy_user_id: localBuddyId,
    score: 1,
    comment: 'Sensitive raw review text from reported user that must stay hidden',
    created_at: earlier,
  });

  // Seed a pre-existing rating from the blocked user that MUST NEVER be exposed!
  ratings.set(blockedMatchId, {
    id: randomUUID(),
    match_id: blockedMatchId,
    rater_user_id: incomingBlockedId,
    rated_buddy_user_id: localBuddyId,
    score: 1,
    comment: 'Blocked user review text that must stay hidden',
    created_at: earlier,
  });

  const isPairBlocked = (a, b) =>
    blocks.some(
      (f) =>
        f.flag_type === 'user_block' &&
        f.status === 'active' &&
        ((f.flagged_by_user_id === a && f.user_id === b) ||
          (f.flagged_by_user_id === b && f.user_id === a)),
    );

  const hasReportBetween = (a, b) =>
    reports.some(
      (r) =>
        ['open', 'in_review', 'resolved_action_taken'].includes(r.status) &&
        ((r.reporter_user_id === a && r.reported_user_id === b) ||
          (r.reporter_user_id === b && r.reported_user_id === a) ||
          r.reported_user_id === b),
    );

  const db = {
    async withTransaction(work) {
      return work(db);
    },
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.includes('FROM core.matches m WHERE m.id = $1')) {
        const m = matches.get(params[0]);
        if (!m) {
          return { rows: [], rowCount: 0 };
        }
        return {
          rows: [
            {
              ...m,
              is_blocked_or_banned: isPairBlocked(
                m.incoming_user_id,
                m.local_buddy_user_id,
              ),
              has_moderation_report: hasReportBetween(
                m.incoming_user_id,
                m.local_buddy_user_id,
              ),
            },
          ],
          rowCount: 1,
        };
      }

      if (normalized.includes('FROM core.buddy_ratings WHERE match_id = $1')) {
        const found = ratings.get(params[0]);
        return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.startsWith('INSERT INTO core.buddy_ratings')) {
        const [matchId, raterUserId, ratedBuddyUserId, score, comment] = params;
        if (ratings.has(matchId)) {
          const err = new Error('duplicate key value violates unique constraint');
          err.code = '23505';
          throw err;
        }
        const row = {
          id: randomUUID(),
          match_id: matchId,
          rater_user_id: raterUserId,
          rated_buddy_user_id: ratedBuddyUserId,
          score,
          comment,
          created_at: new Date(),
        };
        ratings.set(matchId, row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.includes('FROM core.matches m INNER JOIN core.users peer_u')) {
        const viewerId = params[0];
        const rows = [];
        for (const m of matches.values()) {
          if (m.incoming_user_id !== viewerId && m.local_buddy_user_id !== viewerId) {
            continue;
          }
          const eligible =
            m.status === 'accepted_mutual' ||
            (m.status === 'unmatched' && m.matched_at !== null);
          if (!eligible) continue;
          if (isPairBlocked(m.incoming_user_id, m.local_buddy_user_id)) continue;

          const peerId =
            m.incoming_user_id === viewerId
              ? m.local_buddy_user_id
              : m.incoming_user_id;
          const peer = users.get(peerId);
          if (!peer || peer.account_status === 'deleted') continue;

          const br = ratings.get(m.id) ?? null;
          rows.push({
            match_id: m.id,
            match_status: m.status,
            matched_at: m.matched_at,
            ended_at: m.ended_at,
            match_created_at: m.created_at,
            peer_user_id: peer.id,
            peer_role: peer.role,
            peer_first_name: peer.first_name,
            peer_last_name: peer.last_name,
            peer_name_display_mode: peer.name_display_mode,
            peer_home_university_name: peer.home_university_name,
            peer_home_city: peer.home_city,
            peer_host_city: peer.host_city,
            peer_avatar_storage_key: peer.avatar_storage_key,
            has_moderation_restriction: hasReportBetween(viewerId, peerId),
            rating_id: br ? br.id : null,
            rating_rater_user_id: br ? br.rater_user_id : null,
            rating_rated_user_id: br ? br.rated_buddy_user_id : null,
            rating_score: br ? br.score : null,
            rating_comment: br ? br.comment : null,
            rating_created_at: br ? br.created_at : null,
          });
        }
        rows.sort((a, b) => {
          const tsA = (a.ended_at ?? a.matched_at ?? a.match_created_at).getTime();
          const tsB = (b.ended_at ?? b.matched_at ?? b.match_created_at).getTime();
          return tsB - tsA;
        });
        return { rows, rowCount: rows.length };
      }

      if (normalized.includes('AS students_helped_count')) {
        const viewerId = params[0];
        let studentsHelped = 0;
        let completedMatches = 0;
        for (const m of matches.values()) {
          if (m.incoming_user_id !== viewerId && m.local_buddy_user_id !== viewerId) {
            continue;
          }
          if (isPairBlocked(m.incoming_user_id, m.local_buddy_user_id)) continue;
          if (
            m.status === 'accepted_mutual' ||
            (m.status === 'unmatched' && m.matched_at !== null)
          ) {
            studentsHelped += 1;
          }
          if (m.status === 'unmatched' && m.matched_at !== null) {
            completedMatches += 1;
          }
        }

        const visibleScores = [];
        for (const br of ratings.values()) {
          if (br.rated_buddy_user_id !== viewerId) continue;
          if (isPairBlocked(viewerId, br.rater_user_id)) continue;
          if (hasReportBetween(viewerId, br.rater_user_id)) continue;
          visibleScores.push(br.score);
        }

        const avg =
          visibleScores.length > 0
            ? Math.round(
                (visibleScores.reduce((sum, s) => sum + s, 0) /
                  visibleScores.length) *
                  10,
              ) / 10
            : null;

        return {
          rows: [
            {
              students_helped_count: studentsHelped,
              completed_matches_count: completedMatches,
              ratings_count: visibleScores.length,
              average_rating: avg,
            },
          ],
          rowCount: 1,
        };
      }

      throw new Error(`Unhandled SQL in Phase 8 harness: ${normalized}`);
    },
  };

  const repo = new RatingsRepository(db);
  const service = new RatingsService(repo);

  return {
    localBuddyId,
    incomingActiveId,
    incomingCompletedId,
    incomingBlockedId,
    incomingReportedId,
    outsiderId,
    activeMatchId,
    completedMatchId,
    blockedMatchId,
    reportedMatchId,
    proposedMatchId,
    ratings,
    service,
  };
}

test('Zod rating schemas and tag/comment encoder enforce 1..5 bounds and 500-char DB constraint', () => {
  assert.equal(
    shared.CreateBuddyRatingRequestSchema.safeParse({
      matchId: randomUUID(),
      score: 0,
    }).success,
    false,
  );
  assert.equal(
    shared.CreateBuddyRatingRequestSchema.safeParse({
      matchId: randomUUID(),
      score: 6,
    }).success,
    false,
  );
  assert.equal(
    shared.CreateBuddyRatingRequestSchema.safeParse({
      matchId: randomUUID(),
      score: 5,
      tags: ['helpful', 'not_a_real_tag'],
    }).success,
    false,
  );

  const parsed = shared.CreateBuddyRatingRequestSchema.parse({
    matchId: randomUUID(),
    score: 5,
    tags: ['helpful', 'great_local_tips', 'helpful'],
    comment: '  Showed me the S-Bahn ticket machine and campus library!  ',
  });
  assert.deepEqual(parsed.tags, ['helpful', 'great_local_tips']);
  assert.equal(
    parsed.comment,
    'Showed me the S-Bahn ticket machine and campus library!',
  );

  const encoded = encodeRatingComment(parsed.tags, parsed.comment);
  assert.ok(encoded !== null && encoded.length <= 500);
  const decoded = decodeRatingComment(encoded);
  assert.deepEqual(decoded.tags, ['helpful', 'great_local_tips']);
  assert.equal(decoded.comment, parsed.comment);

  // Tags-only encoding
  const tagsOnly = encodeRatingComment(['friendly', 'responsive']);
  assert.deepEqual(decodeRatingComment(tagsOnly), {
    tags: ['friendly', 'responsive'],
    comment: null,
  });

  // Plain legacy comment without tag header
  assert.deepEqual(decodeRatingComment('Super kind buddy!'), {
    tags: [],
    comment: 'Super kind buddy!',
  });

  assert.equal(formatSemesterLabel(new Date('2026-03-10T00:00:00Z')), 'Spring 2026');
  assert.equal(formatSemesterLabel(new Date('2026-10-10T00:00:00Z')), 'Fall 2026');
});

test('POST /ratings submits valid ratings, enforces IDOR/eligibility, and rejects duplicates with 409 Conflict', async () => {
  const h = createRatingsHarness();

  // Outsider IDOR -> 403
  await assert.rejects(
    () =>
      h.service.submitRating(h.outsiderId, {
        matchId: h.activeMatchId,
        score: 5,
        tags: ['helpful'],
      }),
    (err) => err && err.status === 403,
  );

  // Unaccepted (proposed) match -> 403
  await assert.rejects(
    () =>
      h.service.submitRating(h.incomingActiveId, {
        matchId: h.proposedMatchId,
        score: 5,
        tags: [],
      }),
    (err) => err && err.status === 403,
  );

  // Blocked match -> 403
  await assert.rejects(
    () =>
      h.service.submitRating(h.incomingBlockedId, {
        matchId: h.blockedMatchId,
        score: 4,
        tags: [],
      }),
    (err) => err && err.status === 403,
  );

  // Valid rating on active match succeeds
  const first = await h.service.submitRating(h.incomingActiveId, {
    matchId: h.activeMatchId,
    score: 5,
    tags: ['helpful', 'great_local_tips'],
    comment: 'Helped me register my address and find the Mensa.',
  });
  assert.equal(first.score, 5);
  assert.equal(first.ratedUserId, h.localBuddyId);
  assert.deepEqual(first.tags, ['helpful', 'great_local_tips']);
  assert.equal(
    first.comment,
    'Helped me register my address and find the Mensa.',
  );

  // Duplicate (match_id, rater_id) submission -> 409 Conflict
  await assert.rejects(
    () =>
      h.service.submitRating(h.incomingActiveId, {
        matchId: h.activeMatchId,
        score: 4,
        tags: ['friendly'],
      }),
    (err) => err && err.status === 409 && err.errorCode === 'CONFLICT',
  );

  // Valid rating on completed match succeeds
  const second = await h.service.submitRating(h.incomingCompletedId, {
    matchId: h.completedMatchId,
    score: 4,
    tags: ['friendly', 'responsive'],
  });
  assert.equal(second.score, 4);
  assert.deepEqual(second.tags, ['friendly', 'responsive']);
  assert.equal(second.comment, null);
});

test('GET /matches/history and GET /profile/stats compute accurate averages and hide blocked/reported review data', async () => {
  const h = createRatingsHarness();

  await h.service.submitRating(h.incomingActiveId, {
    matchId: h.activeMatchId,
    score: 5,
    tags: ['helpful', 'great_local_tips'],
    comment: 'Best orientation walk around Munich!',
  });
  await h.service.submitRating(h.incomingCompletedId, {
    matchId: h.completedMatchId,
    score: 4,
    tags: ['friendly'],
  });

  const stats = await h.service.getProfileStats(h.localBuddyId);
  // Blocked match excluded; active, completed, and reported matches count = 3
  assert.equal(stats.studentsHelpedCount, 3);
  assert.equal(stats.completedMatchesCount, 1);
  // Only the 2 clean ratings (5 and 4) count -> average 4.5 (blocked/reported 1-star reviews excluded!)
  assert.equal(stats.ratingsCount, 2);
  assert.equal(stats.averageRating, 4.5);

  const history = await h.service.getMatchHistory(h.localBuddyId);
  assert.equal(history.stats.averageRating, 4.5);

  // Blocked match MUST NOT appear in history at all
  assert.equal(
    history.matches.some((m) => m.matchId === h.blockedMatchId),
    false,
  );

  // Reported match raw review data MUST NEVER be exposed
  const reportedItem = history.matches.find(
    (m) => m.matchId === h.reportedMatchId,
  );
  assert.ok(reportedItem);
  assert.equal(reportedItem.receivedRating, null);
  assert.equal(reportedItem.givenRating, null);
  assert.equal(reportedItem.canRate, false);

  const serializedHistory = JSON.stringify(history);
  assert.equal(
    serializedHistory.includes('Sensitive raw review text from reported user'),
    false,
  );
  assert.equal(
    serializedHistory.includes('Blocked user review text'),
    false,
  );

  // Privacy-filtered peer names and ratings are returned properly
  const completedItem = history.matches.find(
    (m) => m.matchId === h.completedMatchId,
  );
  assert.ok(completedItem);
  assert.equal(completedItem.displayName, 'S. R.');
  assert.equal(completedItem.homeUniversityName, 'University of Bologna');
  assert.equal(completedItem.status, 'completed');
  assert.equal(completedItem.receivedRating.score, 4);
  assert.deepEqual(completedItem.receivedRating.tags, ['friendly']);

  const activeItem = history.matches.find((m) => m.matchId === h.activeMatchId);
  assert.ok(activeItem);
  assert.equal(activeItem.displayName, 'Elif Kaya');
  assert.equal(activeItem.receivedRating.score, 5);
  assert.deepEqual(activeItem.receivedRating.tags, [
    'helpful',
    'great_local_tips',
  ]);
});

test('Phase 8 mobile copy and components obey Airbnb/Midas rules (zero em/en dashes, full i18n keys)', () => {
  const en = JSON.parse(
    readFileSync(resolve(__dirname, '../apps/mobile/src/i18n/en.json'), 'utf8'),
  );
  assert.equal(
    en.history.emptyTitle,
    'Your past buddy matches will appear here',
  );
  assert.equal(en.ratings.tags.helpful, 'Helpful');
  assert.equal(en.ratings.tags.friendly, 'Friendly');
  assert.equal(en.ratings.tags.great_local_tips, 'Great local tips');
  assert.equal(en.ratings.tags.responsive, 'Responsive');

  for (const relPath of [
    '../apps/mobile/src/components/ratings/RateBuddySheet.tsx',
    '../apps/mobile/src/screens/BuddyHistoryScreen.tsx',
    '../apps/mobile/src/screens/ProfileScreen.tsx',
  ]) {
    const content = readFileSync(resolve(__dirname, relPath), 'utf8');
    assert.equal(content.includes('\u2014'), false, `${relPath} has em dash`);
    assert.equal(content.includes('\u2013'), false, `${relPath} has en dash`);
  }
});
