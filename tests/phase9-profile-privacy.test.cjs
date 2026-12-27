const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');

const { apiEnvironment } = require('../packages/config/dist/index.js');
const shared = require('../packages/shared/dist/index.js');
const { AuthRepository } = require('../apps/api/dist/db/repositories/auth.repository.js');
const { ProfileRepository } = require('../apps/api/dist/db/repositories/profile.repository.js');
const { AvatarSanitizerService } = require('../apps/api/dist/profile/avatar-sanitizer.js');
const {
  ProfileService,
  maskPhoneNumber,
} = require('../apps/api/dist/profile/profile.service.js');
const { PhoneEncryptionService } = require('../apps/api/dist/security/phone-crypto.js');
const { LocalObjectStorageService } = require('../apps/api/dist/security/storage.port.js');

function createTestConfig() {
  return apiEnvironment.parse({
    PORT: '3000',
    DATABASE_URL:
      'postgresql://erasmus_app:secret@erasmus-db.eu-central-1.rds.amazonaws.com:5432/erasmus_buddy?sslmode=require',
    JWT_ACCESS_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
    PHONE_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
  });
}

function createPhase9Harness() {
  const config = createTestConfig();
  const phoneCrypto = new PhoneEncryptionService(config);
  const userId = randomUUID();
  const uniId = '11111111-1111-4111-8111-111111111101';
  const now = new Date('2026-11-10T10:00:00.000Z');

  const users = new Map([
    [
      userId,
      {
        id: userId,
        email: 'omer.celik@istanbul.edu.tr',
        password_hash: '$argon2id$v=19$m=19456,t=2,p=1$stub',
        email_verified_at: now,
        role: 'local_buddy',
        account_status: 'active',
        locale: 'en',
        is_student_verified: true,
        university_id: uniId,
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
      userId,
      {
        user_id: userId,
        first_name: 'Omer',
        last_name: 'Celik',
        name_display_mode: 'initials',
        age: 22,
        degree_level: 'bachelor',
        home_university_id: uniId,
        home_university_name: 'Istanbul University',
        home_city: 'Istanbul',
        host_university_id: null,
        host_university_name: null,
        host_city: null,
        approximate_district: 'Fatih',
        goals: ['city_tour', 'campus'],
        languages: ['en', 'tr'],
        avatar_storage_key: `avatars/${userId}.webp`,
        avatar_exif_stripped: true,
        home_phone_encrypted: phoneCrypto.encryptPhone('+905321112233', userId),
        secondary_emergency_phone_encrypted: null,
        learning_agreement_status: 'deferred',
        is_available_for_matching: true,
        created_at: now,
        updated_at: now,
      },
    ],
  ]);

  const consentLogs = [
    {
      id: randomUUID(),
      user_id: userId,
      consent_type: 'information_notice',
      policy_version: '2026-11-v1',
      is_granted: true,
      timestamp: now,
    },
    {
      id: randomUUID(),
      user_id: userId,
      consent_type: 'location_matching',
      policy_version: '2026-11-v1',
      is_granted: true,
      timestamp: now,
    },
    {
      id: randomUUID(),
      user_id: userId,
      consent_type: 'cross_border_transfer',
      policy_version: '2026-11-v1',
      is_granted: false,
      timestamp: now,
    },
    {
      id: randomUUID(),
      user_id: userId,
      consent_type: 'marketing',
      policy_version: '2026-11-v1',
      is_granted: false,
      timestamp: now,
    },
  ];

  let clockOffsetMs = 1000;

  const db = {
    state: { users, profiles, consentLogs },
    async withTransaction(work) {
      return work(db);
    },
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.includes('FROM core.users WHERE id = $1')) {
        const user = users.get(params[0]);
        return { rows: user ? [{ ...user }] : [], rowCount: user ? 1 : 0 };
      }

      if (normalized.includes('FROM core.user_profiles WHERE user_id = $1')) {
        const profile = profiles.get(params[0]);
        return { rows: profile ? [{ ...profile }] : [], rowCount: profile ? 1 : 0 };
      }

      if (normalized.startsWith('UPDATE core.user_profiles SET goals = $2')) {
        const [
          uid,
          goals,
          approximateDistrict,
          nameDisplayMode,
          homePhoneEncrypted,
          secondaryEncrypted,
          languages,
        ] = params;
        const profile = profiles.get(uid);
        if (!profile) {
          return { rows: [], rowCount: 0 };
        }
        profile.goals = [...goals];
        profile.approximate_district = approximateDistrict;
        profile.name_display_mode = nameDisplayMode;
        profile.home_phone_encrypted = homePhoneEncrypted;
        profile.secondary_emergency_phone_encrypted = secondaryEncrypted;
        profile.languages = [...languages];
        profile.updated_at = new Date();
        return { rows: [{ ...profile }], rowCount: 1 };
      }

      if (normalized.startsWith('INSERT INTO core.consent_logs')) {
        const [uid, consentType, policyVersion, isGranted] = params;
        clockOffsetMs += 1000;
        const row = {
          id: randomUUID(),
          user_id: uid,
          consent_type: consentType,
          policy_version: policyVersion,
          is_granted: isGranted,
          timestamp: new Date(now.getTime() + clockOffsetMs),
        };
        consentLogs.push(row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.includes('FROM core.consent_logs WHERE user_id = $1')) {
        const uid = params[0];
        const latestByType = new Map();
        for (const entry of consentLogs) {
          if (entry.user_id !== uid) continue;
          const prev = latestByType.get(entry.consent_type);
          if (!prev || entry.timestamp.getTime() >= prev.timestamp.getTime()) {
            latestByType.set(entry.consent_type, entry);
          }
        }
        const rows = [...latestByType.values()];
        return { rows, rowCount: rows.length };
      }

      throw new Error(`Unhandled SQL in Phase 9 harness: ${normalized}`);
    },
  };

  const service = new ProfileService(
    new AuthRepository(db),
    new ProfileRepository(db),
    phoneCrypto,
    new AvatarSanitizerService({
      async saveSanitizedAvatar(uid) {
        return {
          storageKey: `avatars/${uid}.webp`,
          avatarUrl: `https://media.erasmusa.local/avatars/${uid}.webp`,
        };
      },
    }),
  );

  return { userId, phoneCrypto, db, service };
}

test('Zod schemas validate PATCH /profile and PATCH /consents payloads strictly', () => {
  assert.equal(shared.ProfileUpdateRequestSchema.safeParse({}).success, false);
  assert.equal(shared.UpdateConsentsRequestSchema.safeParse({}).success, false);

  assert.equal(
    shared.ProfileUpdateRequestSchema.safeParse({
      home_phone: '+905321112233',
      secondary_emergency_phone: '+905321112233',
    }).success,
    false,
  );

  const validProfile = shared.ProfileUpdateRequestSchema.parse({
    approximate_district: '  Besiktas  ',
    name_visibility: 'first_only',
    goals: ['city_tour', 'social'],
  });
  assert.equal(validProfile.approximate_district, 'Besiktas');
  assert.equal(validProfile.name_visibility, 'first_only');

  const validConsents = shared.UpdateConsentsRequestSchema.parse({
    marketing_opt_in: true,
  });
  assert.equal(validConsents.marketing_opt_in, true);
  assert.equal(validConsents.policy_version, shared.CURRENT_POLICY_VERSION);
});

test('GET/PATCH /profile updates district, interests, display name privacy, and AES-256-GCM emergency phones without exposing plaintext', async () => {
  const h = createPhase9Harness();

  const initial = await h.service.getProfileSettings(h.userId);
  assert.equal(initial.approximateDistrict, 'Fatih');
  assert.equal(initial.homePhoneMasked, maskPhoneNumber('+905321112233'));
  assert.equal(initial.homePhoneMasked.includes('5321112233'), false);
  assert.equal(initial.secondaryEmergencyPhoneMasked, null);
  assert.equal(initial.authState.status, 'authenticated');
  assert.equal(
    initial.authState.user.avatarUrl,
    `http://127.0.0.1:3000/static/avatars/${h.userId}.webp`,
  );

  // Backup phone matching existing encrypted primary phone must be rejected with 400
  await assert.rejects(
    () =>
      h.service.updateProfile(h.userId, {
        secondary_emergency_phone: '+905321112233',
      }),
    (err) => err && err.status === 400 && err.errorCode === 'VALIDATION_ERROR',
  );

  const updated = await h.service.updateProfile(h.userId, {
    approximate_district: 'Kadikoy',
    goals: ['city_tour', 'campus', 'academic'],
    name_visibility: 'first_only',
    home_phone: '+905334445566',
    secondary_emergency_phone: '+4915123456789',
  });

  assert.equal(updated.updated, true);
  assert.equal(updated.approximateDistrict, 'Kadikoy');
  assert.equal(updated.authState.status, 'authenticated');
  assert.equal(updated.authState.user.nameDisplayMode, 'first');
  assert.deepEqual(updated.authState.user.goals, ['city_tour', 'campus', 'academic']);
  assert.equal(updated.homePhoneMasked.endsWith('5566'), true);
  assert.equal(updated.secondaryEmergencyPhoneMasked.endsWith('6789'), true);

  // Raw plaintext must NEVER leak in serialized response
  const serialized = JSON.stringify(updated);
  assert.equal(serialized.includes('+905334445566'), false);
  assert.equal(serialized.includes('+4915123456789'), false);

  // Verify encrypted storage in DB decrypts properly with userId AAD
  const stored = h.db.state.profiles.get(h.userId);
  assert.equal(
    h.phoneCrypto.decryptPhone(stored.home_phone_encrypted, h.userId),
    '+905334445566',
  );
  assert.equal(
    h.phoneCrypto.decryptPhone(
      stored.secondary_emergency_phone_encrypted,
      h.userId,
    ),
    '+4915123456789',
  );
});

test('GET/PATCH /consents appends new immutable rows to core.consent_logs with timestamp and policy_version', async () => {
  const h = createPhase9Harness();

  const initial = await h.service.getConsents(h.userId);
  assert.equal(initial.information_notice_read, true);
  assert.equal(initial.explicit_location_matching, true);
  assert.equal(initial.marketing_opt_in, false);
  assert.equal(h.db.state.consentLogs.length, 4);

  // Toggle marketing ON and location matching OFF -> appends 2 new immutable rows
  const afterToggle = await h.service.updateConsents(h.userId, {
    policy_version: '2026-11-v1',
    marketing_opt_in: true,
    explicit_location_matching: false,
  });

  assert.equal(afterToggle.marketing_opt_in, true);
  assert.equal(afterToggle.explicit_location_matching, false);
  assert.equal(afterToggle.information_notice_read, true);
  assert.equal(h.db.state.consentLogs.length, 6);

  // Previous consent history remains immutable (original marketing=false row untouched)
  const marketingRows = h.db.state.consentLogs.filter(
    (row) => row.consent_type === 'marketing',
  );
  assert.equal(marketingRows.length, 2);
  assert.equal(marketingRows[0].is_granted, false);
  assert.equal(marketingRows[1].is_granted, true);
  assert.ok(marketingRows[1].timestamp.getTime() > marketingRows[0].timestamp.getTime());
});

test('LocalObjectStorageService physically removes stored avatar and blocks path traversal', async () => {
  const storage = new LocalObjectStorageService();
  const testDir = resolve(process.cwd(), 'uploads/avatars');
  mkdirSync(testDir, { recursive: true });
  const key = `avatars/phase9-delete-test-${randomUUID()}.webp`;
  const fullPath = resolve(process.cwd(), 'uploads', key);
  writeFileSync(fullPath, Buffer.from('test-avatar-bytes'));
  assert.equal(existsSync(fullPath), true);

  await storage.deleteObject(key);
  assert.equal(existsSync(fullPath), false);

  // Path traversal attempt must be silently ignored without throwing
  await storage.deleteObject('../../package.json');
  assert.equal(existsSync(resolve(process.cwd(), 'package.json')), true);
});

test('Phase 9 mobile copy and screens enforce zero jargon, zero em/en dashes, and DELETE confirmation', () => {
  const enRaw = readFileSync(
    resolve(__dirname, '../apps/mobile/src/i18n/en.json'),
    'utf8',
  );
  assert.equal(enRaw.includes('\u2014'), false);
  assert.equal(enRaw.includes('\u2013'), false);

  for (const banned of ['AES-256', 'E.164', 'Hard Delete', 'KVKK table', 'SecureStore', 'JWT']) {
    assert.equal(
      enRaw.includes(banned),
      false,
      `en.json must not contain jargon: ${banned}`,
    );
  }

  for (const relPath of [
    '../apps/mobile/src/components/profile/DeleteAccountModal.tsx',
    '../apps/mobile/src/screens/EditProfileScreen.tsx',
    '../apps/mobile/src/screens/PrivacySettingsScreen.tsx',
    '../apps/mobile/src/screens/ProfileScreen.tsx',
  ]) {
    const src = readFileSync(resolve(__dirname, relPath), 'utf8');
    assert.equal(src.includes('\u2014'), false, `${relPath} has em dash`);
    assert.equal(src.includes('\u2013'), false, `${relPath} has en dash`);
  }

  const modalSrc = readFileSync(
    resolve(__dirname, '../apps/mobile/src/components/profile/DeleteAccountModal.tsx'),
    'utf8',
  );
  assert.ok(modalSrc.includes("const CONFIRMATION_KEYWORD = 'DELETE'"));
});
