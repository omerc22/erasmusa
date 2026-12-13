const assert = require('node:assert/strict');
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const { z } = require('../packages/shared/node_modules/zod');
const shared = require('../packages/shared/dist/index.js');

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
    if (specifier === 'zod') return { z };
    if (specifier in extraRequires) return extraRequires[specifier];
    return require(specifier);
  };

  const fn = new Function('require', 'module', 'exports', transpiled.outputText);
  fn(customRequire, moduleObj, moduleObj.exports);
  return moduleObj.exports;
}

function createMemorySecureStorage(initial = {}) {
  let accessToken = initial.accessToken ?? null;
  let refreshToken = initial.refreshToken ?? null;
  let snapshot = initial.snapshot ?? null;
  let clearCalls = 0;

  return {
    get state() {
      return { accessToken, refreshToken, snapshot, clearCalls };
    },
    async getAccessToken() {
      return accessToken;
    },
    async getRefreshToken() {
      return refreshToken;
    },
    async setTokens(tokens) {
      accessToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
    },
    async getSessionSnapshot() {
      return snapshot;
    },
    async setSessionSnapshot(next) {
      snapshot = next;
    },
    async clearAll() {
      accessToken = null;
      refreshToken = null;
      snapshot = null;
      clearCalls += 1;
    },
  };
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const { ApiClient } = loadTranspiledTs(
  resolve(__dirname, '../apps/mobile/src/lib/apiClient.ts'),
);
const { canAccessRouteGroup, resolveAuthRedirect } = loadTranspiledTs(
  resolve(__dirname, '../apps/mobile/src/navigation/guardLogic.ts'),
);

test('ApiClient queues concurrent 401 requests behind a single refresh call and retries with rotated token', async () => {
  const initialRefresh = 'r'.repeat(48);
  const rotatedRefresh = 'n'.repeat(48);
  const storage = createMemorySecureStorage({
    accessToken: 'expired-access-token',
    refreshToken: initialRefresh,
  });

  let refreshCalls = 0;
  let sessionExpiredCalls = 0;

  const fetchFn = async (url, init = {}) => {
    const authHeader = init.headers?.Authorization;

    if (url.endsWith('/api/v1/auth/refresh')) {
      refreshCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return jsonResponse(200, {
        accessToken: 'fresh-access-token',
        refreshToken: rotatedRefresh,
        expiresInSeconds: 900,
      });
    }

    if (authHeader === 'Bearer expired-access-token') {
      return jsonResponse(401, {
        code: 'UNAUTHORIZED',
        message: 'Access token expired.',
      });
    }

    if (authHeader === 'Bearer fresh-access-token') {
      return jsonResponse(200, { ok: true, path: url });
    }

    return jsonResponse(401, { code: 'UNAUTHORIZED', message: 'Missing token' });
  };

  const client = new ApiClient({
    baseUrl: 'https://api.erasmus-buddy.test',
    storage,
    fetchFn,
    onSessionExpired: () => {
      sessionExpiredCalls += 1;
    },
  });

  const schema = z.strictObject({ ok: z.literal(true), path: z.string() });
  const [resA, resB] = await Promise.all([
    client.request({ path: '/api/v1/profile', method: 'GET', responseSchema: schema }),
    client.request({ path: '/api/v1/matches', method: 'GET', responseSchema: schema }),
  ]);

  assert.equal(refreshCalls, 1, 'Expected single-flight refresh mutex');
  assert.equal(sessionExpiredCalls, 0);
  assert.equal(resA.ok, true);
  assert.equal(resB.ok, true);
  assert.equal(storage.state.accessToken, 'fresh-access-token');
  assert.equal(storage.state.refreshToken, rotatedRefresh);
});

test('ApiClient clears SecureStore and triggers unauthenticated transition when refresh fails', async () => {
  const storage = createMemorySecureStorage({
    accessToken: 'expired-access-token',
    refreshToken: 'r'.repeat(48),
  });
  let expiredTriggered = false;

  const fetchFn = async (url) => {
    if (url.endsWith('/api/v1/auth/refresh')) {
      return jsonResponse(401, {
        code: 'UNAUTHORIZED',
        message: 'Refresh token revoked.',
      });
    }
    return jsonResponse(401, {
      code: 'UNAUTHORIZED',
      message: 'Access token expired.',
    });
  };

  const client = new ApiClient({
    baseUrl: 'https://api.erasmus-buddy.test',
    storage,
    fetchFn,
    onSessionExpired: () => {
      expiredTriggered = true;
    },
  });

  await assert.rejects(
    () =>
      client.request({
        path: '/api/v1/profile',
        method: 'GET',
        responseSchema: z.strictObject({ ok: z.boolean() }),
      }),
    (err) => err.code === 'UNAUTHORIZED' && err.status === 401,
  );

  assert.equal(expiredTriggered, true);
  assert.equal(storage.state.clearCalls, 1);
  assert.equal(storage.state.accessToken, null);
  assert.equal(storage.state.refreshToken, null);
});

test('ApiClient rejects malformed API responses that fail Zod schema validation', async () => {
  const storage = createMemorySecureStorage({
    accessToken: 'valid-token',
    refreshToken: 'r'.repeat(48),
  });

  const client = new ApiClient({
    baseUrl: 'https://api.erasmus-buddy.test',
    storage,
    fetchFn: async () => jsonResponse(200, { unexpectedField: 123 }),
  });

  await assert.rejects(
    () =>
      client.request({
        path: '/api/v1/match-card',
        method: 'GET',
        responseSchema: shared.ApproximateLocationSchema,
      }),
    (err) => err.status === 502 && err.code === 'INTERNAL_ERROR',
  );
});

test('route guards prevent unverified and onboarding users from accessing restricted route groups', () => {
  const unauth = { status: 'unauthenticated' };
  const pending = { status: 'pending_edu_verification', email: 'elif.kaya@itu.edu.tr' };
  const onboarding = {
    status: 'onboarding',
    user: { id: '3c1f2e91-1f8e-4e92-a3e4-8a8d08e294b1' },
  };
  const authed = {
    status: 'authenticated',
    user: { id: '9e2d4a11-7b31-4c22-91a8-19d74b0c7e52' },
  };

  // Unauthenticated cannot enter verification, onboarding, or tabs
  assert.equal(canAccessRouteGroup(unauth, '(public)'), true);
  assert.equal(canAccessRouteGroup(unauth, '(onboarding)'), false);
  assert.equal(canAccessRouteGroup(unauth, '(tabs)'), false);
  assert.equal(resolveAuthRedirect(unauth, '(tabs)', false), '/(public)/pre-guide');
  assert.equal(resolveAuthRedirect(unauth, '(tabs)', true), '/(public)/login');

  // Pending edu verification cannot enter onboarding or tabs
  assert.equal(canAccessRouteGroup(pending, '(verification)'), true);
  assert.equal(canAccessRouteGroup(pending, '(onboarding)'), false);
  assert.equal(canAccessRouteGroup(pending, '(tabs)'), false);
  assert.equal(resolveAuthRedirect(pending, '(onboarding)', false), '/(verification)/pending');
  assert.equal(resolveAuthRedirect(pending, '(tabs)', false), '/(verification)/pending');

  // Onboarding cannot enter tabs or public
  assert.equal(canAccessRouteGroup(onboarding, '(onboarding)'), true);
  assert.equal(canAccessRouteGroup(onboarding, '(tabs)'), false);
  assert.equal(resolveAuthRedirect(onboarding, '(tabs)', false), '/(onboarding)');

  // Authenticated can only enter tabs
  assert.equal(canAccessRouteGroup(authed, '(tabs)'), true);
  assert.equal(canAccessRouteGroup(authed, '(public)'), false);
  assert.equal(resolveAuthRedirect(authed, '(public)', false), '/(tabs)');

  // Loading never allows group access or triggers premature redirects
  assert.equal(canAccessRouteGroup({ status: 'loading' }, '(tabs)'), false);
  assert.equal(resolveAuthRedirect({ status: 'loading' }, '(tabs)', false), null);
});

test('mobile UI enforces zero AsyncStorage, zero drop shadows/gradients, and full i18n Phase 2 keys', () => {
  const en = JSON.parse(
    readFileSync(resolve(__dirname, '../apps/mobile/src/i18n/en.json'), 'utf8'),
  );
  assert.equal(en.preGuide.skip, 'Skip');
  assert.equal(en.preGuide.continueToSignUp, 'Get started');
  assert.equal(en.preGuide.alreadyHaveAccount, 'Already have an account? Log in');
  assert.ok(en.preGuide.slides.whatYouNeed.title);
  assert.ok(en.preGuide.slides.studentVerification.title);
  assert.ok(en.preGuide.slides.learningAgreement.title);
  assert.ok(en.preGuide.slides.privacySafety.title);

  function collectFiles(dir) {
    const out = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        out.push(...collectFiles(full));
      } else if (full.endsWith('.ts') || full.endsWith('.tsx')) {
        out.push(full);
      }
    }
    return out;
  }

  const mobileFiles = [
    ...collectFiles(resolve(__dirname, '../apps/mobile/src')),
    ...collectFiles(resolve(__dirname, '../apps/mobile/app')),
  ];

  for (const file of mobileFiles) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /@react-native-async-storage\/async-storage/, file);
    assert.doesNotMatch(content, /shadowOpacity|shadowRadius|shadowOffset|elevation:/, file);
    assert.doesNotMatch(content, /LinearGradient|expo-linear-gradient/, file);
  }
});
