const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');

const {
  getCardElevation,
  palette,
  radius,
} = require('../packages/shared/dist/index.js');

test('Phase 6.5 design tokens lock Airbnb Warmth + Midas Simplicity radii and elevation', () => {
  assert.equal(radius.card, 16);
  assert.equal(radius.input, 12);
  assert.equal(radius.banner, 12);
  assert.equal(radius.bubble, 18);
  assert.equal(radius.pill, 9999);

  const lightElevation = getCardElevation('light');
  assert.equal(lightElevation.shadowColor, '#0F1B2D');
  assert.equal(lightElevation.shadowOpacity, 0.06);
  assert.equal(lightElevation.shadowRadius, 12);

  const darkElevation = getCardElevation('dark');
  assert.equal(darkElevation.shadowOpacity, 0);
  assert.equal(darkElevation.elevation, 0);

  // Palette values remain unchanged
  assert.equal(palette.light.bg, '#F4F7FA');
  assert.equal(palette.dark.bg, '#0B111A');
  assert.equal(palette.light.primary, '#2667C9');
  assert.equal(palette.dark.primary, '#63A0F8');
});

test('Phase 6.5 en.json contains zero em/en dashes and zero technical jargon', () => {
  const enRaw = readFileSync(
    resolve(__dirname, '../apps/mobile/src/i18n/en.json'),
    'utf8',
  );

  // Zero em dashes or en dashes
  assert.equal(enRaw.includes('\u2014'), false, 'en.json must not contain em dashes');
  assert.equal(enRaw.includes('\u2013'), false, 'en.json must not contain en dashes');

  // Zero technical jargon
  for (const banned of ['AES-256', 'E.164', 'SAML 2.0', 'EXIF', 'HTTPS']) {
    assert.equal(
      enRaw.includes(banned),
      false,
      `en.json must not contain technical jargon: ${banned}`,
    );
  }

  const parsed = JSON.parse(enRaw);
  assert.equal(
    parsed.profileSetup.contactPrivacyHint,
    'Kept private. Used only for emergencies.',
  );
  assert.equal(parsed.profileSetup.contactSectionTitle, 'Emergency contacts');
  assert.equal(parsed.profileSetup.homePhoneLabel, 'Phone number');
  assert.equal(
    parsed.profileSetup.secondaryPhoneLabel,
    'Backup contact (optional)',
  );
  assert.equal(
    parsed.studidVerify.attributionFooter,
    'Verified by Studid · Official university login',
  );
  assert.equal(parsed.studidVerify.startAction, 'Verify with my university');
  assert.equal(parsed.studidVerify.statusRejected, 'Could not verify yet');
  assert.equal(parsed.onboarding.shellEmpty, undefined);
});

test('Phase 6.5 mobile screens contain zero em/en dashes and use new primitives & bottom tabs', () => {
  const screensDir = resolve(__dirname, '../apps/mobile/src/screens');
  const screenFiles = readdirSync(screensDir).filter((f) => f.endsWith('.tsx'));

  for (const file of screenFiles) {
    const content = readFileSync(resolve(screensDir, file), 'utf8');
    assert.equal(
      content.includes('\u2014'),
      false,
      `${file} must not contain em dashes`,
    );
    assert.equal(
      content.includes('\u2013'),
      false,
      `${file} must not contain en dashes`,
    );
  }

  const tabsLayout = readFileSync(
    resolve(__dirname, '../apps/mobile/app/(tabs)/_layout.tsx'),
    'utf8',
  );
  assert.ok(tabsLayout.includes('BottomTabBar'));

  const profileSetup = readFileSync(
    resolve(__dirname, '../apps/mobile/src/screens/ProfileSetupScreen.tsx'),
    'utf8',
  );
  assert.ok(profileSetup.includes('PhoneInput'));
});
