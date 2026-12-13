const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');

const { apiEnvironment } = require('../packages/config/dist/index.js');
const { AdminRepository } = require('../apps/api/dist/db/repositories/admin.repository.js');
const { AuthRepository } = require('../apps/api/dist/db/repositories/auth.repository.js');
const {
  ADMIN_SESSION_COOKIE_NAME,
  AdminAuthGuard,
} = require('../apps/api/dist/modules/admin/admin-auth.guard.js');
const {
  AdminService,
  extractSosCoordinatesFromNote,
} = require('../apps/api/dist/modules/admin/admin.service.js');
const { PasswordService } = require('../apps/api/dist/security/password.js');
const { PhoneEncryptionService } = require('../apps/api/dist/security/phone-crypto.js');
const { TokenService } = require('../apps/api/dist/security/tokens.js');

function createTestConfig() {
  return apiEnvironment.parse({
    PORT: '3000',
    DATABASE_URL:
      'postgresql://erasmus_app:secret@erasmus-db.eu-central-1.rds.amazonaws.com:5432/erasmus_buddy?sslmode=require',
    JWT_ACCESS_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
    PHONE_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
  });
}

function createAdminHarness() {
  const config = createTestConfig();
  const passwordService = new PasswordService();
  const tokenService = new TokenService(config);
  const phoneCrypto = new PhoneEncryptionService(config);

  const adminId = randomUUID();
  const studentId = randomUUID();
  const reporterId = randomUUID();
  const reportId = randomUUID();
  const sosAlertId = randomUUID();
  const matchId = randomUUID();
  const now = new Date('2026-12-01T12:00:00.000Z');

  const users = new Map([
    [
      adminId,
      {
        id: adminId,
        email: 'moderator@erasmusa.app',
        password_hash: '$argon2id$v=19$m=19456,t=2,p=1$stub',
        email_verified_at: now,
        role: 'local_buddy',
        account_status: 'active',
        locale: 'en',
        is_student_verified: true,
        university_id: randomUUID(),
        verified_at: now,
        is_admin: true,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ],
    [
      studentId,
      {
        id: studentId,
        email: 'bad.actor@uni.edu',
        password_hash: '$argon2id$v=19$m=19456,t=2,p=1$stub',
        email_verified_at: now,
        role: 'incoming',
        account_status: 'active',
        locale: 'en',
        is_student_verified: true,
        university_id: randomUUID(),
        verified_at: now,
        is_admin: false,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ],
    [
      reporterId,
      {
        id: reporterId,
        email: 'elif.kaya@itu.edu.tr',
        password_hash: '$argon2id$v=19$m=19456,t=2,p=1$stub',
        email_verified_at: now,
        role: 'local_buddy',
        account_status: 'active',
        locale: 'en',
        is_student_verified: true,
        university_id: randomUUID(),
        verified_at: now,
        is_admin: false,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ],
  ]);

  const profiles = new Map([
    [
      studentId,
      {
        user_id: studentId,
        first_name: 'Alex',
        last_name: 'Novak',
        home_university_name: 'Charles University',
        home_phone_encrypted: phoneCrypto.encryptPhone('+420601112233', studentId),
        secondary_emergency_phone_encrypted: phoneCrypto.encryptPhone(
          '+420602998877',
          studentId,
        ),
      },
    ],
    [
      reporterId,
      {
        user_id: reporterId,
        first_name: 'Elif',
        last_name: 'Kaya',
        home_university_name: 'Istanbul Technical University',
        home_phone_encrypted: phoneCrypto.encryptPhone('+905321234567', reporterId),
        secondary_emergency_phone_encrypted: null,
      },
    ],
  ]);

  const reports = new Map([
    [
      reportId,
      {
        id: reportId,
        reporter_user_id: reporterId,
        reported_user_id: studentId,
        match_id: matchId,
        reason: 'harassment',
        details: 'Sent repeated rude messages',
        status: 'open',
        assigned_admin_id: null,
        resolution_notes: null,
        resolved_at: null,
        created_at: now,
        updated_at: now,
      },
    ],
  ]);

  const flags = [];
  const bans = [];
  const auditLogs = [];
  const refreshTokens = [
    { id: randomUUID(), user_id: studentId, revoked_at: null },
    { id: randomUUID(), user_id: studentId, revoked_at: null },
  ];
  const matchRequests = [
    { id: randomUUID(), incoming_user_id: studentId, status: 'searching' },
  ];
  const matches = [
    {
      id: matchId,
      incoming_user_id: studentId,
      local_buddy_user_id: reporterId,
      status: 'accepted_mutual',
      ended_at: null,
      ended_by_user_id: null,
    },
  ];
  const sosAlerts = new Map([
    [
      sosAlertId,
      {
        id: sosAlertId,
        triggered_by_user_id: studentId,
        match_id: matchId,
        approximate_city: 'Munich',
        approximate_district: 'Maxvorstadt',
        note: 'Need urgent help | Consented foreground GPS: 48.14972, 11.56789',
        status: 'active',
        acknowledged_by_admin_id: null,
        acknowledged_at: null,
        resolved_by_admin_id: null,
        resolved_at: null,
        created_at: now,
      },
    ],
  ]);

  const db = {
    state: {
      users,
      profiles,
      reports,
      flags,
      bans,
      auditLogs,
      refreshTokens,
      matchRequests,
      matches,
      sosAlerts,
    },
    async withTransaction(work) {
      return work(db);
    },
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.includes('FROM core.users WHERE id = $1')) {
        const u = users.get(params[0]);
        return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
      }

      if (normalized.includes('FROM core.users WHERE email = $1')) {
        const found = [...users.values()].find((u) => u.email === params[0]);
        return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
      }

      if (normalized.includes('FROM core.user_profiles WHERE user_id = $1')) {
        const p = profiles.get(params[0]);
        return { rows: p ? [{ ...p }] : [], rowCount: p ? 1 : 0 };
      }

      if (normalized.startsWith('INSERT INTO moderation.moderation_audit_logs')) {
        const [actorAdminId, targetUserId, action, entityType, entityId, metaJson] = params;
        const row = {
          id: randomUUID(),
          actor_admin_id: actorAdminId,
          target_user_id: targetUserId,
          action,
          entity_type: entityType,
          entity_id: entityId,
          metadata: JSON.parse(metaJson),
          created_at: new Date(),
        };
        auditLogs.push(row);
        return { rows: [{ id: row.id }], rowCount: 1 };
      }

      if (normalized.startsWith('SELECT COUNT(*)::int AS total FROM moderation.user_reports')) {
        return { rows: [{ total: reports.size }], rowCount: 1 };
      }

      if (normalized.includes('FROM moderation.user_reports r INNER JOIN core.users ru')) {
        const rows = [...reports.values()].map((r) => {
          const ru = users.get(r.reporter_user_id);
          const rp = profiles.get(r.reporter_user_id);
          const tu = users.get(r.reported_user_id);
          const tp = profiles.get(r.reported_user_id);
          return {
            ...r,
            reporter_email: ru?.email ?? null,
            reporter_first_name: rp?.first_name ?? null,
            reporter_last_name: rp?.last_name ?? null,
            reported_email: tu?.email ?? null,
            reported_first_name: tp?.first_name ?? null,
            reported_last_name: tp?.last_name ?? null,
            reported_university_name: tp?.home_university_name ?? null,
            reported_account_status: tu?.account_status ?? 'active',
            reported_active_flag_count: flags.filter(
              (f) => f.user_id === r.reported_user_id && f.status === 'active',
            ).length,
            reported_total_report_count: [...reports.values()].filter(
              (r2) => r2.reported_user_id === r.reported_user_id,
            ).length,
          };
        });
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('UPDATE moderation.user_reports SET')) {
        const [rId, status, assignedAdminId, notes, isResolved] = params;
        const row = reports.get(rId);
        if (!row) return { rows: [], rowCount: 0 };
        row.status = status;
        row.assigned_admin_id = assignedAdminId;
        row.resolution_notes = notes ?? row.resolution_notes;
        row.resolved_at = isResolved ? row.resolved_at ?? new Date() : null;
        row.updated_at = new Date();
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('INSERT INTO moderation.user_flags')) {
        const [userId, flaggedBy, flagType, severity, reason] = params;
        const row = {
          id: randomUUID(),
          user_id: userId,
          flagged_by_user_id: flaggedBy,
          flag_type: flagType,
          severity,
          status: 'active',
          reason,
          created_at: new Date(),
        };
        flags.push(row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('INSERT INTO moderation.user_bans')) {
        const [userId, adminUserId, banType, reason, sourceReportId, expiresAt] = params;
        const row = {
          id: randomUUID(),
          user_id: userId,
          banned_by_admin_id: adminUserId,
          ban_type: banType,
          reason,
          source_report_id: sourceReportId,
          expires_at: expiresAt,
          revoked_at: null,
          revoked_by_admin_id: null,
          created_at: new Date(),
        };
        bans.push(row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith("UPDATE core.users SET account_status = 'banned'")) {
        const u = users.get(params[0]);
        if (u) u.account_status = 'banned';
        return { rows: [], rowCount: u ? 1 : 0 };
      }

      if (normalized.startsWith('UPDATE core.refresh_tokens SET revoked_at = COALESCE')) {
        let count = 0;
        for (const rt of refreshTokens) {
          if (rt.user_id === params[0] && rt.revoked_at === null) {
            rt.revoked_at = new Date();
            count += 1;
          }
        }
        return { rows: [], rowCount: count };
      }

      if (normalized.startsWith("UPDATE core.match_requests SET status = 'cancelled'")) {
        let count = 0;
        for (const mr of matchRequests) {
          if (mr.incoming_user_id === params[0] && mr.status === 'searching') {
            mr.status = 'cancelled';
            count += 1;
          }
        }
        return { rows: [], rowCount: count };
      }

      if (normalized.includes('FROM pg_type t')) {
        return { rows: [{ labels: ['proposed', 'accepted_mutual', 'unmatched', 'blocked'] }], rowCount: 1 };
      }

      if (normalized.startsWith('UPDATE core.matches SET status = $3')) {
        const [userId, endedBy, targetStatus] = params;
        let count = 0;
        for (const m of matches) {
          if (
            (m.incoming_user_id === userId || m.local_buddy_user_id === userId) &&
            ['proposed', 'accepted_by_incoming', 'accepted_by_local', 'accepted_mutual'].includes(m.status)
          ) {
            m.status = targetStatus;
            m.ended_at = new Date();
            m.ended_by_user_id = endedBy;
            count += 1;
          }
        }
        return { rows: [], rowCount: count };
      }

      if (normalized.startsWith('UPDATE moderation.user_bans SET revoked_at = now()')) {
        const [userId, revokedBy] = params;
        const revokedIds = [];
        for (const b of bans) {
          if (b.user_id === userId && b.revoked_at === null) {
            b.revoked_at = new Date();
            b.revoked_by_admin_id = revokedBy;
            revokedIds.push({ id: b.id });
          }
        }
        return { rows: revokedIds, rowCount: revokedIds.length };
      }

      if (normalized.startsWith("UPDATE core.users SET account_status = 'active'")) {
        const u = users.get(params[0]);
        if (u && u.account_status === 'banned') u.account_status = 'active';
        return { rows: [], rowCount: u ? 1 : 0 };
      }

      if (normalized.includes('FROM moderation.sos_alerts s INNER JOIN core.users u')) {
        const rows = [...sosAlerts.values()].map((s) => {
          const u = users.get(s.triggered_by_user_id);
          const p = profiles.get(s.triggered_by_user_id);
          return {
            ...s,
            student_first_name: p?.first_name ?? null,
            student_last_name: p?.last_name ?? null,
            student_email: u?.email ?? null,
            university_name: p?.home_university_name ?? null,
          };
        });
        return { rows, rowCount: rows.length };
      }

      if (normalized.includes('FROM moderation.sos_alerts s INNER JOIN core.user_profiles p')) {
        const s = sosAlerts.get(params[0]);
        if (!s) return { rows: [], rowCount: 0 };
        const p = profiles.get(s.triggered_by_user_id);
        if (!p) return { rows: [], rowCount: 0 };
        return {
          rows: [
            {
              alert_id: s.id,
              user_id: p.user_id,
              first_name: p.first_name,
              last_name: p.last_name,
              home_phone_encrypted: p.home_phone_encrypted,
              secondary_emergency_phone_encrypted: p.secondary_emergency_phone_encrypted,
            },
          ],
          rowCount: 1,
        };
      }

      if (normalized.startsWith('UPDATE moderation.sos_alerts SET')) {
        const [aId, status, adminUserId, notes, isResolved] = params;
        const s = sosAlerts.get(aId);
        if (!s) return { rows: [], rowCount: 0 };
        s.status = status;
        s.acknowledged_by_admin_id = s.acknowledged_by_admin_id ?? adminUserId;
        s.acknowledged_at = s.acknowledged_at ?? new Date();
        if (isResolved) {
          s.resolved_by_admin_id = adminUserId;
          s.resolved_at = s.resolved_at ?? new Date();
        }
        if (notes) {
          s.note = s.note ? `${s.note} | Admin note: ${notes}` : notes;
        }
        return { rows: [s], rowCount: 1 };
      }

      if (normalized.includes('FROM analytics.verification_metrics')) {
        return {
          rows: [
            { role: 'incoming', outcome: 'initiated', total: 50 },
            { role: 'incoming', outcome: 'verified', total: 40 },
            { role: 'local_buddy', outcome: 'initiated', total: 30 },
            { role: 'local_buddy', outcome: 'verified', total: 24 },
          ],
          rowCount: 4,
        };
      }

      if (normalized.includes("date_trunc('week', occurred_at)")) {
        return {
          rows: [
            { week_start: '2026-11-23', requests: 20, proposed: 16, mutual_matches: 12 },
            { week_start: '2026-11-30', requests: 30, proposed: 24, mutual_matches: 18 },
          ],
          rowCount: 2,
        };
      }

      if (normalized.includes('GROUP BY host_city')) {
        return {
          rows: [
            { host_city: 'Munich', requests: 25, mutual_matches: 18 },
            { host_city: 'Berlin', requests: 15, mutual_matches: 10 },
          ],
          rowCount: 2,
        };
      }

      if (normalized.includes('FROM analytics.v_moderation_queue_summary')) {
        return {
          rows: [
            {
              open_reports: 1,
              in_review_reports: 0,
              active_bans: 0,
              active_sos_alerts: 1,
            },
          ],
          rowCount: 1,
        };
      }

      throw new Error(`Unhandled SQL in Phase 10-11 harness: ${normalized}`);
    },
  };

  const authRepo = new AuthRepository(db);
  const adminRepo = new AdminRepository(db);
  const guard = new AdminAuthGuard(tokenService, authRepo);
  const service = new AdminService(
    authRepo,
    adminRepo,
    passwordService,
    tokenService,
    phoneCrypto,
  );

  return {
    adminId,
    studentId,
    reporterId,
    reportId,
    sosAlertId,
    matchId,
    tokenService,
    guard,
    service,
    db,
  };
}

test('AdminAuthGuard enforces 403 for student JWTs and 401 when unauthenticated, while accepting valid admin HTTP-only cookie', async () => {
  const h = createAdminHarness();

  const makeCtx = (headers) => {
    const req = { headers };
    return {
      req,
      ctx: {
        switchToHttp: () => ({
          getRequest: () => req,
        }),
      },
    };
  };

  // Unauthenticated -> 401
  const noAuth = makeCtx({});
  await assert.rejects(
    () => h.guard.canActivate(noAuth.ctx),
    (err) => err && err.status === 401,
  );

  // Standard student Bearer token -> 403 Forbidden
  const studentToken = h.tokenService.signAccessToken(h.studentId, 'incoming').accessToken;
  const studentBearer = makeCtx({ authorization: `Bearer ${studentToken}` });
  await assert.rejects(
    () => h.guard.canActivate(studentBearer.ctx),
    (err) => err && err.status === 403,
  );

  // Student token stuffed in admin cookie -> 403 Forbidden
  const studentCookie = makeCtx({
    cookie: `${ADMIN_SESSION_COOKIE_NAME}=${studentToken}`,
  });
  await assert.rejects(
    () => h.guard.canActivate(studentCookie.ctx),
    (err) => err && err.status === 403,
  );

  // Admin token for non-admin user -> 403 Forbidden
  const fakeAdminForStudent = h.tokenService.signAdminAccessToken(h.studentId).accessToken;
  const nonAdminCookie = makeCtx({
    cookie: `${ADMIN_SESSION_COOKIE_NAME}=${fakeAdminForStudent}`,
  });
  await assert.rejects(
    () => h.guard.canActivate(nonAdminCookie.ctx),
    (err) => err && err.status === 403,
  );

  // Valid admin cookie -> passes
  const adminToken = h.tokenService.signAdminAccessToken(h.adminId).accessToken;
  const validAdmin = makeCtx({
    cookie: `${ADMIN_SESSION_COOKIE_NAME}=${adminToken}`,
  });
  const allowed = await h.guard.canActivate(validAdmin.ctx);
  assert.equal(allowed, true);
});

test('Moderation workflow updates reports, flags users, enforces immediate ban (revokes tokens, cancels requests, blocks matches), and writes audit logs', async () => {
  const h = createAdminHarness();

  const list = await h.service.listReports({ page: 1, limit: 25 });
  assert.equal(list.total, 1);
  assert.equal(list.items[0].status, 'open');

  const updated = await h.service.updateReport(h.adminId, h.reportId, {
    status: 'reviewing',
    notes: 'Checking message history',
  });
  assert.equal(updated.status, 'reviewing');
  assert.ok(updated.auditLogId);

  const flagged = await h.service.flagUser(h.adminId, h.studentId, {
    flag_type: 'safety_watch',
    severity: 'high',
    reason: 'Repeated harassment reports',
  });
  assert.equal(flagged.severity, 'high');

  const banRes = await h.service.banUser(h.adminId, h.studentId, {
    ban_type: 'permanent',
    reason: 'Confirmed harassment violation',
    source_report_id: h.reportId,
  });
  assert.equal(banRes.revokedTokensCount, 2);
  assert.equal(banRes.cancelledRequestsCount, 1);
  assert.equal(banRes.blockedMatchesCount, 1);
  assert.equal(h.db.state.users.get(h.studentId).account_status, 'banned');
  assert.equal(h.db.state.matches[0].status, 'blocked');
  assert.equal(h.db.state.matchRequests[0].status, 'cancelled');
  assert.equal(
    h.db.state.refreshTokens.every((t) => t.revoked_at !== null),
    true,
  );

  const unbanRes = await h.service.unbanUser(h.adminId, h.studentId);
  assert.equal(unbanRes.unbanned, true);
  assert.equal(unbanRes.revokedBansCount, 1);
  assert.equal(h.db.state.users.get(h.studentId).account_status, 'active');

  // Every single action created an immutable audit log entry
  const actions = h.db.state.auditLogs.map((l) => l.action);
  assert.deepEqual(actions, [
    'report_assigned',
    'flag_created',
    'user_banned',
    'user_unbanned',
  ]);
});

test('SOS alerts hide phones in list view, require audited reveal-contacts POST, and support status resolution', async () => {
  const h = createAdminHarness();

  assert.deepEqual(
    extractSosCoordinatesFromNote('Help | Consented foreground GPS: 48.14972, 11.56789'),
    { lat: 48.14972, lng: 11.56789 },
  );

  const list = await h.service.listSosAlerts();
  assert.equal(list.activeCount, 1);
  assert.equal(list.alerts[0].coordinates.lat, 48.14972);
  assert.equal(list.alerts[0].coordinates.lng, 11.56789);

  // Decrypted emergency phones MUST NEVER appear in list response
  const serializedList = JSON.stringify(list);
  assert.equal(serializedList.includes('+420601112233'), false);
  assert.equal(serializedList.includes('+420602998877'), false);

  // Reveal contacts decrypts server-side and writes mandatory audit log
  const revealed = await h.service.revealSosEmergencyContacts(
    h.adminId,
    h.sosAlertId,
  );
  assert.equal(revealed.primaryEmergencyPhone, '+420601112233');
  assert.equal(revealed.secondaryEmergencyPhone, '+420602998877');
  assert.equal(revealed.auditAction, 'sos_contacts_revealed');

  const auditEntry = h.db.state.auditLogs.find(
    (l) => l.id === revealed.auditLogId,
  );
  assert.ok(auditEntry);
  assert.equal(auditEntry.action, 'emergency_phone_disclosed');
  assert.equal(auditEntry.metadata.event, 'sos_contacts_revealed');

  // Acknowledge + Resolve
  const ack = await h.service.updateSosAlertStatus(h.adminId, h.sosAlertId, {
    status: 'acknowledged',
    notes: 'Called local campus security',
  });
  assert.equal(ack.status, 'acknowledged');

  const resolved = await h.service.updateSosAlertStatus(h.adminId, h.sosAlertId, {
    status: 'resolved',
    notes: 'Student confirmed safe',
  });
  assert.equal(resolved.status, 'resolved');
});

test('Anonymized analytics overview aggregates strictly from analytics schema with zero raw PII', async () => {
  const h = createAdminHarness();
  const overview = await h.service.getAnonymizedAnalyticsOverview();

  assert.equal(overview.verifiedStudents.total, 64);
  assert.equal(overview.verifiedStudents.incoming, 40);
  assert.equal(overview.verifiedStudents.localBuddy, 24);
  assert.equal(overview.verificationCompletionRate, 80);
  assert.equal(overview.matchAcceptanceRate, 75);
  assert.equal(overview.weeklyFunnel.length, 2);
  assert.equal(overview.topHostCities[0].city, 'Munich');
  assert.equal(overview.queueSummary.activeSosAlerts, 1);

  const serialized = JSON.stringify(overview);
  assert.equal(serialized.includes('@'), false, 'Analytics must contain zero emails');
  assert.equal(serialized.includes('+420'), false, 'Analytics must contain zero phones');
  assert.equal(serialized.includes('Novak'), false, 'Analytics must contain zero names');
});
