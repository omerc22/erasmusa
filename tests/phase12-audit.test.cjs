const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { existsSync, readdirSync, readFileSync, statSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const { z } = require('../packages/shared/node_modules/zod');
const shared = require('../packages/shared/dist/index.js');
const { isOriginAllowed } = require('../apps/api/dist/security/http-hardening.js');

function loadTranspiledTs(filePath) {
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
    if (specifier === 'zod') return { z };
    return require(specifier);
  };

  const fn = new Function('require', 'module', 'exports', transpiled.outputText);
  fn(customRequire, moduleObj, moduleObj.exports);
  return moduleObj.exports;
}

function collectSourceFiles(dir) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (full.endsWith('.ts') || full.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

test('Phase 12 Deep Link Zod validator accepts valid erasmusa:// routes and safely rejects malformed/untrusted links', () => {
  const { parseIncomingDeepLink } = loadTranspiledTs(
    resolve(__dirname, '../apps/mobile/src/navigation/deepLinks.ts'),
  );

  const validMatchId = randomUUID();
  assert.deepEqual(
    parseIncomingDeepLink(`erasmusa://chat/${validMatchId}`),
    { ok: true, targetRoute: `/(tabs)/chat/${validMatchId}` },
  );

  assert.deepEqual(
    parseIncomingDeepLink(`erasmusa://studid-callback?state=${'a'.repeat(24)}`),
    { ok: true, targetRoute: '/(verification)/pending' },
  );

  assert.deepEqual(
    parseIncomingDeepLink(`erasmusa://match/${validMatchId}`),
    { ok: true, targetRoute: '/(tabs)' },
  );

  // Malformed UUID -> safe fallback
  assert.deepEqual(
    parseIncomingDeepLink('erasmusa://chat/not-a-uuid'),
    { ok: false, fallbackRoute: '/', reason: 'invalid_params' },
  );

  // Too-short Studid state -> safe fallback
  assert.deepEqual(
    parseIncomingDeepLink('erasmusa://studid-callback?state=short'),
    { ok: false, fallbackRoute: '/', reason: 'invalid_params' },
  );

  // Untrusted scheme / external host -> safe fallback
  assert.deepEqual(
    parseIncomingDeepLink('javascript:alert(1)'),
    { ok: false, fallbackRoute: '/', reason: 'unsupported_scheme' },
  );
  assert.deepEqual(
    parseIncomingDeepLink('https://evil.example.com/chat/' + validMatchId),
    { ok: false, fallbackRoute: '/', reason: 'unsupported_scheme' },
  );
  assert.deepEqual(
    parseIncomingDeepLink('erasmusa://admin/hack'),
    { ok: false, fallbackRoute: '/', reason: 'invalid_route' },
  );
});

test('Phase 12 strict CORS allowlist blocks wildcards and untrusted origins in production', () => {
  const prodOpts = {
    configuredOrigins: ['https://app.erasmusa.app', 'https://admin.erasmusa.app', '*'],
    isProduction: true,
  };

  assert.equal(isOriginAllowed('https://admin.erasmusa.app', prodOpts), true);
  assert.equal(isOriginAllowed('https://app.erasmusa.app', prodOpts), true);
  assert.equal(isOriginAllowed('http://localhost:8081', prodOpts), false);
  assert.equal(isOriginAllowed('https://attacker.evil', prodOpts), false);

  // Dev mode allows local Expo / Next.js IPv4 and IPv6 origins
  assert.equal(
    isOriginAllowed('http://localhost:3001', {
      configuredOrigins: [],
      isProduction: false,
    }),
    true,
  );
  assert.equal(
    isOriginAllowed('http://[::1]:8081', {
      configuredOrigins: [],
      isProduction: false,
    }),
    true,
  );
  assert.equal(
    isOriginAllowed('http://[2001:db8::1]:3001', {
      configuredOrigins: [],
      isProduction: false,
    }),
    true,
  );
  assert.equal(
    isOriginAllowed('http://[::1]:8081', prodOpts),
    false,
  );
});

test('Phase 12 security & privacy audit across mobile, API, and admin workspaces', () => {
  const mobileFiles = [
    ...collectSourceFiles(resolve(__dirname, '../apps/mobile/src')),
    ...collectSourceFiles(resolve(__dirname, '../apps/mobile/app')),
  ];
  const adminFiles = [
    ...collectSourceFiles(resolve(__dirname, '../apps/admin/src')),
    ...collectSourceFiles(resolve(__dirname, '../apps/admin/app')),
  ];
  const apiFiles = collectSourceFiles(resolve(__dirname, '../apps/api/src'));

  // 1. Mobile: zero AsyncStorage, zero backend secrets, zero admin routes, zero console.log
  for (const file of mobileFiles) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /@react-native-async-storage\/async-storage/, file);
    assert.doesNotMatch(content, /DATABASE_URL|PHONE_ENCRYPTION_KEY|JWT_ACCESS_SECRET|SMTP_PASS/, file);
    assert.doesNotMatch(content, /\/api\/v1\/admin/, file);
    assert.doesNotMatch(content, /\bconsole\.log\s*\(/, file);
  }

  // 2. API & Admin: zero console.log in source
  for (const file of [...apiFiles, ...adminFiles]) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /\bconsole\.log\s*\(/, file);
  }

  // 3. Background screen-blur privacy active on StudidVerifyScreen and ChatScreen
  const studidScreen = readFileSync(
    resolve(__dirname, '../apps/mobile/src/screens/StudidVerifyScreen.tsx'),
    'utf8',
  );
  const chatScreen = readFileSync(
    resolve(__dirname, '../apps/mobile/src/screens/ChatScreen.tsx'),
    'utf8',
  );
  assert.ok(studidScreen.includes('PrivacyBlurOverlay'));
  assert.ok(chatScreen.includes('PrivacyBlurOverlay'));

  // 4. Zero em/en dashes and zero technical jargon across mobile en.json and admin strings/components
  const enRaw = readFileSync(
    resolve(__dirname, '../apps/mobile/src/i18n/en.json'),
    'utf8',
  );
  const adminStringsRaw = readFileSync(
    resolve(__dirname, '../apps/admin/src/strings.ts'),
    'utf8',
  );
  for (const [label, text] of [
    ['en.json', enRaw],
    ['admin/strings.ts', adminStringsRaw],
  ]) {
    assert.equal(text.includes('\u2014'), false, `${label} contains em dash`);
    assert.equal(text.includes('\u2013'), false, `${label} contains en dash`);
    for (const banned of ['AES-256', 'E.164', 'SAML 2.0', 'Hard Delete', 'KVKK table']) {
      assert.equal(text.includes(banned), false, `${label} contains jargon: ${banned}`);
    }
  }

  for (const file of adminFiles) {
    const content = readFileSync(file, 'utf8');
    assert.equal(content.includes('\u2014'), false, `${file} contains em dash`);
    assert.equal(content.includes('\u2013'), false, `${file} contains en dash`);
  }

  // 5. Env templates and production README exist with required configuration keys
  const apiEnvExample = readFileSync(
    resolve(__dirname, '../apps/api/.env.example'),
    'utf8',
  );
  for (const requiredKey of [
    'DATABASE_URL',
    'JWT_ACCESS_SECRET',
    'PHONE_ENCRYPTION_KEY_BASE64',
    'SMTP_HOST',
    'STUDID_API_BASE_URL',
    'SAFETY_ALERT_EMAIL',
  ]) {
    assert.ok(apiEnvExample.includes(requiredKey), `apps/api/.env.example missing ${requiredKey}`);
  }

  const adminEnvExample = readFileSync(
    resolve(__dirname, '../apps/admin/.env.example'),
    'utf8',
  );
  assert.ok(adminEnvExample.includes('NEXT_PUBLIC_API_BASE_URL'));

  const readme = readFileSync(resolve(__dirname, '../README.md'), 'utf8');
  assert.ok(readme.includes('database/schema.sql'));
  assert.ok(readme.includes('pnpm typecheck'));
  assert.ok(readme.includes('pnpm build'));
});
