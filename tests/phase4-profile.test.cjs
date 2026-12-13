const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const sharp = require('../apps/api/node_modules/sharp');

const { apiEnvironment } = require('../packages/config/dist/index.js');
const { AuthRepository } = require('../apps/api/dist/db/repositories/auth.repository.js');
const { ProfileRepository } = require('../apps/api/dist/db/repositories/profile.repository.js');
const { MailerService } = require('../apps/api/dist/lib/mailer.js');
const { LaPdfParserService } = require('../apps/api/dist/onboarding/la-pdf-parser.js');
const { AvatarSanitizerService } = require('../apps/api/dist/profile/avatar-sanitizer.js');
const { ProfileService } = require('../apps/api/dist/profile/profile.service.js');
const { PhoneEncryptionService } = require('../apps/api/dist/security/phone-crypto.js');
const { UniversitiesController } = require('../apps/api/dist/universities/universities.controller.js');

function createTestConfig(overrides = {}) {
  return apiEnvironment.parse({
    PORT: '3000',
    DATABASE_URL:
      'postgresql://erasmus_app:secret@erasmus-db.eu-central-1.rds.amazonaws.com:5432/erasmus_buddy?sslmode=require',
    JWT_ACCESS_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
    PHONE_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
    ...overrides,
  });
}

function createPhase4MockDb(seedUser) {
  const users = new Map([[seedUser.id, { ...seedUser }]]);
  const profiles = new Map();

  const db = {
    state: { users, profiles },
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

      if (normalized.startsWith('INSERT INTO core.user_profiles')) {
        const [
          userId,
          firstName,
          lastName,
          nameDisplayMode,
          age,
          degreeLevel,
          homeUniversityId,
          homeUniversityName,
          homeCity,
          hostUniversityId,
          hostUniversityName,
          hostCity,
          goals,
          languages,
          homePhoneEncrypted,
          secondaryEmergencyPhoneEncrypted,
          learningAgreementStatus,
        ] = params;
        const now = new Date();
        const existing = profiles.get(userId);
        const row = {
          user_id: userId,
          first_name: firstName,
          last_name: lastName,
          name_display_mode: nameDisplayMode,
          age,
          degree_level: degreeLevel,
          home_university_id: homeUniversityId,
          home_university_name: homeUniversityName,
          home_city: homeCity,
          host_university_id: hostUniversityId,
          host_university_name: hostUniversityName,
          host_city: hostCity,
          approximate_district: null,
          goals,
          languages,
          avatar_storage_key: existing?.avatar_storage_key ?? null,
          avatar_exif_stripped: existing?.avatar_exif_stripped ?? false,
          home_phone_encrypted: homePhoneEncrypted,
          secondary_emergency_phone_encrypted: secondaryEmergencyPhoneEncrypted,
          learning_agreement_status: learningAgreementStatus,
          is_available_for_matching: true,
          created_at: existing?.created_at ?? now,
          updated_at: now,
        };
        profiles.set(userId, row);
        return { rows: [row], rowCount: 1 };
      }

      if (normalized.startsWith('UPDATE core.user_profiles SET avatar_storage_key = $2')) {
        const [userId, storageKey] = params;
        const profile = profiles.get(userId);
        if (profile) {
          profile.avatar_storage_key = storageKey;
          profile.avatar_exif_stripped = true;
          profile.updated_at = new Date();
        }
        return { rows: [], rowCount: profile ? 1 : 0 };
      }

      if (normalized.startsWith('UPDATE core.users SET account_status = \'active\'')) {
        const user = users.get(params[0]);
        if (
          !user ||
          !['onboarding', 'active'].includes(user.account_status) ||
          !user.is_student_verified
        ) {
          return { rows: [], rowCount: 0 };
        }
        user.account_status = 'active';
        user.updated_at = new Date();
        return { rows: [user], rowCount: 1 };
      }

      throw new Error(`Unhandled SQL in Phase 4 test harness: ${normalized}`);
    },
  };

  return db;
}

test('rebrand to erasmusa and dark-mode surfaceAlt input styling are applied', () => {
  const en = JSON.parse(
    readFileSync(resolve(__dirname, '../apps/mobile/src/i18n/en.json'), 'utf8'),
  );
  assert.equal(en.app.name, 'erasmusa');
  assert.ok(en.auth.noAccountPrompt.includes('erasmusa'));

  const textFieldSrc = readFileSync(
    resolve(__dirname, '../apps/mobile/src/components/ui/TextField.tsx'),
    'utf8',
  );
  assert.match(textFieldSrc, /backgroundColor:\s*theme\.surfaceAlt/);
});

test('GET /api/v1/universities searches across name, city, and Erasmus codes', () => {
  const controller = new UniversitiesController();

  const byCode = controller.search({ q: 'PL POZNAN02', limit: 5 });
  assert.equal(byCode.items[0].name, 'Poznan University of Technology');
  assert.equal(byCode.items[0].erasmus_code, 'PL POZNAN02');

  const byCity = controller.search({ q: 'Istanbul', limit: 10 });
  assert.ok(byCity.items.some((u) => u.erasmus_code === 'TR ISTANBU03'));

  const fuzzy = controller.search({ q: 'munich tech', limit: 5 });
  assert.equal(fuzzy.items[0].name, 'Technical University of Munich');
});

test('fixed LA PDF parser detects Erasmus codes and multi-line OLA Receiving Institution headers', async () => {
  const olaBuffer = Buffer.from(
    '%PDF-1.7\nOnline Learning Agreement\nReceiving Institution\nName and Erasmus code: Politechnika Poznanska (PL POZNAN02)\n',
    'utf8',
  );

  const parser = new LaPdfParserService({
    async extractText(buf) {
      return buf.toString('utf8');
    },
  });

  const result = await parser.parseAndDestroy(olaBuffer, 'application/pdf');
  assert.equal(result.parsedSuccessfully, true);
  assert.equal(result.pdfDestroyed, true);
  assert.equal(result.candidates[0].name, 'Poznan University of Technology');
  assert.equal(result.candidates[0].confidence, 'high');
  assert.equal(olaBuffer.every((b) => b === 0), true);
});

test('MailerService handles disabled SMTP cleanly and constructs transporter when configured', async () => {
  const disabledMailer = new MailerService(createTestConfig());
  assert.equal(disabledMailer.isConfigured(), false);
  const res = await disabledMailer.sendVerificationOtp({
    to: 'elif.kaya@itu.edu.tr',
    otpCode: '123456',
    expiresMinutes: 10,
  });
  assert.deepEqual(res, { delivered: false, transport: 'disabled' });

  const configuredMailer = new MailerService(
    createTestConfig({
      SMTP_HOST: 'smtp.erasmusa.test',
      SMTP_PORT: '587',
      SMTP_USER: 'mailer',
      SMTP_PASS: 'secret-pass',
    }),
  );
  assert.equal(configuredMailer.isConfigured(), true);
});

test('AvatarSanitizerService strips EXIF/GPS metadata with sharp and wipes raw upload buffer', async () => {
  const rawJpegWithExif = await sharp({
    create: {
      width: 64,
      height: 64,
      channels: 3,
      background: { r: 38, g: 103, b: 201 },
    },
  })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();

  const savedBuffers = [];
  const sanitizer = new AvatarSanitizerService({
    async saveSanitizedAvatar(userId, buf) {
      savedBuffers.push(buf);
      return {
        storageKey: `avatars/${userId}.webp`,
        avatarUrl: `https://media.erasmusa.local/avatars/${userId}.webp`,
      };
    },
  });

  const userId = randomUUID();
  const res = await sanitizer.sanitizeAndStore(
    userId,
    rawJpegWithExif,
    'image/jpeg',
  );

  assert.equal(res.exifStripped, true);
  assert.equal(savedBuffers.length, 1);

  const outputMeta = await sharp(savedBuffers[0]).metadata();
  assert.equal(outputMeta.format, 'webp');
  assert.equal(outputMeta.exif, undefined);
  assert.equal(rawJpegWithExif.every((b) => b === 0), true);
});

test('ProfileService.completeOnboarding encrypts phones, saves core.user_profiles, and transitions AuthState to authenticated', async () => {
  const config = createTestConfig();
  const user = {
    id: randomUUID(),
    email: 'elif.kaya@itu.edu.tr',
    password_hash: '$argon2id$v=19$m=19456,t=2,p=1$stub',
    email_verified_at: new Date(),
    role: 'incoming',
    account_status: 'onboarding',
    locale: 'en',
    is_student_verified: true,
    university_id: '11111111-1111-4111-8111-111111111101',
    verified_at: new Date(),
    is_admin: false,
    created_at: new Date(),
    updated_at: new Date(),
    deleted_at: null,
  };
  const db = createPhase4MockDb(user);
  const phoneCrypto = new PhoneEncryptionService(config);

  const service = new ProfileService(
    new AuthRepository(db),
    new ProfileRepository(db),
    phoneCrypto,
    new AvatarSanitizerService({
      async saveSanitizedAvatar() {
        return { storageKey: 'avatars/test.webp', avatarUrl: 'https://media.erasmusa.local/avatars/test.webp' };
      },
    }),
  );

  const result = await service.completeOnboarding(user.id, {
    firstName: 'Elif',
    lastName: 'Kaya',
    homePhone: '+905551234567',
    secondaryEmergencyPhone: '+905559876543',
    homeCity: 'Istanbul',
    homeUniversityId: '11111111-1111-4111-8111-111111111101',
    homeUniversityName: 'Istanbul Technical University',
    hostCity: 'Poznan',
    hostUniversityId: '11111111-1111-4111-8111-111111111304',
    hostUniversityName: 'Poznan University of Technology',
    degreeLevel: 'undergraduate',
    age: 21,
    goals: ['city_tour', 'housing_tips', 'public_transport'],
    nameVisibility: 'first_only',
    languages: ['en', 'tr'],
  });

  assert.equal(result.completed, true);
  assert.equal(result.authState.status, 'authenticated');
  assert.equal(result.authState.user.firstName, 'Elif');
  assert.equal(result.authState.user.nameDisplayMode, 'first');
  assert.equal(result.authState.user.degreeLevel, 'bachelor');

  const storedProfile = db.state.profiles.get(user.id);
  assert.notEqual(storedProfile.home_phone_encrypted, '+905551234567');
  assert.equal(
    phoneCrypto.decryptPhone(storedProfile.home_phone_encrypted, user.id),
    '+905551234567',
  );
  assert.equal(
    phoneCrypto.decryptPhone(
      storedProfile.secondary_emergency_phone_encrypted,
      user.id,
    ),
    '+905559876543',
  );
  assert.equal(db.state.users.get(user.id).account_status, 'active');
});
