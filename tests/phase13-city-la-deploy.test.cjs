const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { test } = require('node:test');

const { apiEnvironment } = require('../packages/config/dist/index.js');
const { normalizeCitySlug } = require('../packages/shared/dist/index.js');
const {
  AuthRepository,
} = require('../apps/api/dist/db/repositories/auth.repository.js');
const {
  OnboardingRepository,
} = require('../apps/api/dist/db/repositories/onboarding.repository.js');
const {
  LaPdfParserService,
} = require('../apps/api/dist/onboarding/la-pdf-parser.js');
const {
  OnboardingService,
} = require('../apps/api/dist/onboarding/onboarding.service.js');
const {
  RuntimeSettingsService,
} = require('../apps/api/dist/onboarding/runtime-settings.service.js');
const {
  CityPhotoService,
} = require('../apps/api/dist/modules/cities/city-photo.service.js');
const {
  registerRootHealthRoute,
} = require('../apps/api/dist/health/root-health.js');

const ROOT = resolve(__dirname, '..');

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

test('normalizeCitySlug safely normalizes European/Turkish diacritics and blocks path traversal', () => {
  assert.equal(normalizeCitySlug('İstanbul'), 'istanbul');
  assert.equal(normalizeCitySlug('Poznań'), 'poznan');
  assert.equal(normalizeCitySlug('München'), 'munchen');
  assert.equal(normalizeCitySlug('Kraków'), 'krakow');
  assert.equal(normalizeCitySlug('Cluj-Napoca'), 'cluj-napoca');
  assert.equal(normalizeCitySlug('São Paulo'), 'sao-paulo');

  assert.equal(normalizeCitySlug('../../etc/passwd'), null);
  assert.equal(normalizeCitySlug('..\\windows\\system32'), null);
  assert.equal(normalizeCitySlug('   '), null);
  assert.equal(normalizeCitySlug('!!!'), null);
});

test('CityPhotoService fetches Pexels once, persists image + metadata to disk, and serves subsequent requests from disk cache without Pexels calls', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'erasmusa-city-cache-'));
  try {
    const fakeJpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    let pexelsSearchCalls = 0;
    let imageDownloadCalls = 0;

    const mockFetch = async (url, init = {}) => {
      if (url.startsWith('https://api.pexels.com/v1/search')) {
        pexelsSearchCalls += 1;
        assert.equal(init.headers.Authorization, 'test-pexels-key');
        assert.ok(url.includes('orientation=landscape'));
        return new Response(
          JSON.stringify({
            photos: [
              {
                photographer: 'Marek Nowak',
                src: {
                  landscape: 'https://images.pexels.com/photos/12345/poznan.jpg',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url === 'https://images.pexels.com/photos/12345/poznan.jpg') {
        imageDownloadCalls += 1;
        return new Response(fakeJpegBytes, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        });
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    };

    const config = createTestConfig({ PEXELS_API_KEY: 'test-pexels-key' });
    const service = new CityPhotoService(config, mockFetch, tempDir);

    // First call: hits Pexels once and caches on disk
    const first = await service.getCityPhoto('Poznań');
    assert.equal(first.slug, 'poznan');
    assert.equal(first.imageUrl, '/static/city-photos/poznan.jpg');
    assert.equal(first.photographer, 'Marek Nowak');
    assert.equal(first.source, 'pexels');
    assert.equal(first.cached, false);
    assert.equal(first.isPlaceholder, false);
    assert.equal(pexelsSearchCalls, 1);
    assert.equal(imageDownloadCalls, 1);

    assert.equal(existsSync(join(tempDir, 'poznan.jpg')), true);
    assert.equal(existsSync(join(tempDir, 'poznan.meta.json')), true);

    // Second call (even via a fresh service instance): zero Pexels API calls!
    const freshService = new CityPhotoService(config, mockFetch, tempDir);
    const second = await freshService.getCityPhoto('Poznan');
    assert.equal(second.slug, 'poznan');
    assert.equal(second.imageUrl, '/static/city-photos/poznan.jpg');
    assert.equal(second.photographer, 'Marek Nowak');
    assert.equal(second.cached, true);
    assert.equal(second.isPlaceholder, false);
    assert.equal(pexelsSearchCalls, 1);
    assert.equal(imageDownloadCalls, 1);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('CityPhotoService falls back to key-free Wikimedia when PEXELS_API_KEY is missing and to placeholder on network error', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'erasmusa-city-fallback-'));
  try {
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const config = createTestConfig();
    const wikiService = new CityPhotoService(
      config,
      async (url) => {
        if (url.startsWith('https://en.wikipedia.org/api/rest_v1/page/summary/')) {
          return new Response(
            JSON.stringify({
              title: 'Istanbul',
              thumbnail: {
                source: 'https://upload.wikimedia.org/istanbul-thumb.jpg',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url === 'https://upload.wikimedia.org/istanbul-thumb.jpg') {
          return new Response(fakeJpeg, {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
      tempDir,
    );

    const wikiRes = await wikiService.getCityPhoto('İstanbul');
    assert.equal(wikiRes.slug, 'istanbul');
    assert.equal(wikiRes.imageUrl, '/static/city-photos/istanbul.jpg');
    assert.equal(wikiRes.source, 'wikimedia');
    assert.equal(wikiRes.isPlaceholder, false);

    // Offline / upstream failure -> clean placeholder fallback
    const offlineService = new CityPhotoService(
      config,
      async () => new Response('Not Found', { status: 404 }),
      tempDir,
    );
    const offlineRes = await offlineService.getCityPhoto('UnknownTownXYZ');
    assert.equal(offlineRes.slug, 'unknowntownxyz');
    assert.equal(offlineRes.imageUrl, null);
    assert.equal(offlineRes.source, 'placeholder');
    assert.equal(offlineRes.isPlaceholder, true);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Master Test LA PDF generator produces a valid deterministic PDF and obeys toggleable MASTER_TEST_LA_ENABLED', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'erasmusa-master-la-'));
  try {
    const outPdf = join(tempDir, 'master-test-la.pdf');
    const stdout = execFileSync(
      process.execPath,
      [
        '--experimental-strip-types',
        resolve(ROOT, 'scripts/generate-master-test-la.ts'),
        '--out',
        outPdf,
      ],
      { encoding: 'utf8' },
    );

    assert.equal(existsSync(outPdf), true);
    const pdfBytes = readFileSync(outPdf);
    assert.equal(pdfBytes.subarray(0, 8).toString('utf8'), '%PDF-1.4');
    const sha256 = createHash('sha256').update(pdfBytes).digest('hex');
    assert.ok(stdout.includes(`MASTER_TEST_LA_SHA256=${sha256}`));

    const noopDb = {
      async withTransaction(work) {
        return work(noopDb);
      },
      async query() {
        return { rows: [], rowCount: 0 };
      },
    };
    const parser = new LaPdfParserService({
      async extractText() {
        return '';
      },
    });

    // Disabled by default -> MUST reject Master Test PDF and wipe buffer
    const configDisabled = createTestConfig({
      MASTER_TEST_LA_ENABLED: 'false',
      MASTER_TEST_LA_SHA256: sha256,
    });
    const settings = new RuntimeSettingsService(configDisabled);
    const onboardingService = new OnboardingService(
      new AuthRepository(noopDb),
      new OnboardingRepository(noopDb),
      parser,
      settings,
    );

    const bufWhenDisabled = Buffer.from(pdfBytes);
    await assert.rejects(
      () =>
        onboardingService.extractLearningAgreementPdf(
          bufWhenDisabled,
          'application/pdf',
        ),
      (err) => err.getStatus() === 400 && err.errorCode === 'VALIDATION_ERROR',
    );
    assert.equal(bufWhenDisabled.every((b) => b === 0), true);

    // Toggle enabled via admin runtime setting -> bypass succeeds and unlocks any city/university
    const updatedSettings = settings.setMasterTestLaEnabled(true);
    assert.equal(updatedSettings.masterTestLaEnabled, true);
    assert.equal(updatedSettings.masterTestLaConfigured, true);
    assert.equal(updatedSettings.envDefaultEnabled, false);

    const bufWhenEnabled = Buffer.from(pdfBytes);
    const bypassRes = await onboardingService.extractLearningAgreementPdf(
      bufWhenEnabled,
      'application/pdf',
    );
    assert.equal(bypassRes.parsedSuccessfully, true);
    assert.equal(bypassRes.pdfDestroyed, true);
    assert.equal(bypassRes.isMasterTestBypass, true);
    assert.equal(bypassRes.allowAnyCityAndUniversity, true);
    assert.equal(bufWhenEnabled.every((b) => b === 0), true);

    // Toggle back to disabled -> rejected again
    settings.setMasterTestLaEnabled(false);
    const bufReDisabled = Buffer.from(pdfBytes);
    await assert.rejects(
      () =>
        onboardingService.extractLearningAgreementPdf(
          bufReDisabled,
          'application/pdf',
        ),
      (err) => err.getStatus() === 400 && err.errorCode === 'VALIDATION_ERROR',
    );
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Root GET /health checks AWS RDS connectivity and returns 200 on success / 503 on failure', async () => {
  const routes = new Map();
  const fakeExpress = {
    get(path, handler) {
      routes.set(path, handler);
    },
  };

  registerRootHealthRoute(fakeExpress, {
    async withTransaction(work) {
      return work(this);
    },
    async query(sql) {
      assert.match(sql, /SELECT 1/i);
      return { rows: [{ ok: 1 }], rowCount: 1 };
    },
  });

  const okHandler = routes.get('/health');
  assert.equal(typeof okHandler, 'function');

  const okResult = await new Promise((resolveResult) => {
    const res = {
      statusCode: 0,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        resolveResult({ statusCode: this.statusCode, payload });
      },
    };
    okHandler({}, res);
  });
  assert.equal(okResult.statusCode, 200);
  assert.equal(okResult.payload.status, 'ok');
  assert.equal(okResult.payload.database, 'connected');

  const routesFail = new Map();
  registerRootHealthRoute(
    {
      get(path, handler) {
        routesFail.set(path, handler);
      },
    },
    {
      async withTransaction(work) {
        return work(this);
      },
      async query() {
        throw new Error('RDS unreachable');
      },
    },
  );

  const failResult = await new Promise((resolveResult) => {
    const res = {
      statusCode: 0,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        resolveResult({ statusCode: this.statusCode, payload });
      },
    };
    routesFail.get('/health')({}, res);
  });
  assert.equal(failResult.statusCode, 503);
  assert.equal(failResult.payload.status, 'error');
  assert.equal(failResult.payload.database, 'disconnected');
});

test('Phase 13 deployment files, gitignore cache rules, mandatory LA UI, and zero-dash copy hygiene are intact', () => {
  const requiredFiles = [
    'DEPLOYMENT.md',
    'apps/api/.env.example',
    'apps/api/storage/city-photos/.gitkeep',
    'apps/admin/.env.development',
    'apps/admin/.env.production.example',
    'apps/mobile/.env.example',
    'apps/mobile/app.config.ts',
    'apps/mobile/assets/city-placeholder.png',
    'apps/mobile/src/lib/cityPhotoCache.ts',
    'apps/mobile/src/components/matching/HeroCityCard.tsx',
    'apps/admin/src/components/SettingsPage.tsx',
    'scripts/generate-master-test-la.ts',
  ];

  for (const rel of requiredFiles) {
    assert.equal(
      existsSync(resolve(ROOT, rel)),
      true,
      `Missing Phase 13 file: ${rel}`,
    );
  }

  const gitignore = readFileSync(resolve(ROOT, '.gitignore'), 'utf8');
  assert.ok(gitignore.includes('apps/api/storage/city-photos/*'));
  assert.ok(gitignore.includes('!apps/api/storage/city-photos/.gitkeep'));

  const laScreen = readFileSync(
    resolve(ROOT, 'apps/mobile/src/screens/LearningAgreementScreen.tsx'),
    'utf8',
  );
  assert.equal(laScreen.includes('la-skip-button'), false);
  assert.equal(laScreen.includes('skipAction'), false);
  assert.equal(laScreen.includes('handleDefer'), false);

  const apiEnvExample = readFileSync(
    resolve(ROOT, 'apps/api/.env.example'),
    'utf8',
  );
  assert.ok(apiEnvExample.includes('PEXELS_API_KEY='));
  assert.ok(apiEnvExample.includes('MASTER_TEST_LA_ENABLED=false'));
  assert.ok(apiEnvExample.includes('MASTER_TEST_LA_SHA256='));

  const enJson = readFileSync(
    resolve(ROOT, 'apps/mobile/src/i18n/en.json'),
    'utf8',
  );
  assert.equal(enJson.includes('\u2014'), false, 'en.json contains em dash');
  assert.equal(enJson.includes('\u2013'), false, 'en.json contains en dash');

  const adminStrings = readFileSync(
    resolve(ROOT, 'apps/admin/src/strings.ts'),
    'utf8',
  );
  assert.equal(
    adminStrings.includes('\u2014'),
    false,
    'admin strings contains em dash',
  );
  assert.equal(
    adminStrings.includes('\u2013'),
    false,
    'admin strings contains en dash',
  );

  // Confirm randomUUID import sanity for test isolation
  assert.equal(typeof randomUUID(), 'string');
});
