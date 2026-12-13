const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const shared = require('../packages/shared/dist/index.js');

test('design tokens lock palette and Phase 6.5 Airbnb Warmth + Midas Simplicity radii', () => {
  assert.equal(shared.palette.light.bg, '#F4F7FA');
  assert.equal(shared.palette.dark.bg, '#0B111A');
  assert.equal(shared.palette.light.primary, '#2667C9');
  assert.equal(shared.palette.dark.primary, '#63A0F8');
  assert.equal(shared.palette.light.coral, '#E06D53');
  assert.equal(shared.palette.dark.coral, '#F28B72');
  assert.equal(shared.palette.light.sage, '#1F8A70');
  assert.equal(shared.palette.dark.sage, '#45C4A0');
  assert.equal(shared.palette.light.amber, '#C87A19');
  assert.equal(shared.palette.dark.amber, '#F0B45A');

  assert.equal(shared.radius.card, 16);
  assert.equal(shared.radius.input, 12);
  assert.equal(shared.radius.banner, 12);
  assert.equal(shared.radius.bubble, 18);
  assert.equal(shared.radius.pill, 9999);
  assert.equal(shared.borderWidth.hairline, 1);
});

test('auth state machine discriminated union validates all 4 states', () => {
  assert.deepEqual(
    shared.AuthStateSchema.parse({ status: 'unauthenticated' }),
    { status: 'unauthenticated' },
  );
  assert.deepEqual(
    shared.AuthStateSchema.parse({ status: 'pending_edu_verification' }),
    { status: 'pending_edu_verification' },
  );

  const onboardingState = shared.AuthStateSchema.parse({
    status: 'onboarding',
    user: {
      id: '3c1f2e91-1f8e-4e92-a3e4-8a8d08e294b1',
      email: 'elif.kaya@itu.edu.tr',
      role: 'incoming',
      is_student_verified: true,
      university_id: 'f4b86a7b-6e3f-44bb-8c4f-2a5f6f3b0c41',
      verified_at: '2026-11-23T10:15:00Z',
      homeUniversityName: 'Istanbul Technical University',
      homeCityName: 'Istanbul',
      hostUniversityId: null,
      hostUniversityName: null,
      hostCityName: null,
      learningAgreementDeferred: true,
      nextOnboardingStep: 'profile_setup',
    },
  });
  assert.equal(onboardingState.status, 'onboarding');

  const authenticatedState = shared.AuthStateSchema.parse({
    status: 'authenticated',
    user: {
      id: '9e2d4a11-7b31-4c22-91a8-19d74b0c7e52',
      email: 'lukas.berger@tum.de',
      role: 'local_buddy',
      is_student_verified: true,
      university_id: '8d73c1a2-4c29-4a1f-b7f1-0c82e7b11304',
      verified_at: '2026-11-20T09:00:00Z',
      firstName: 'Lukas',
      lastName: 'Berger',
      nameDisplayMode: 'first',
      age: 22,
      degreeLevel: 'bachelor',
      homeUniversityId: '8d73c1a2-4c29-4a1f-b7f1-0c82e7b11304',
      homeUniversityName: 'Technical University of Munich',
      homeCityName: 'Munich',
      hostUniversityId: null,
      hostUniversityName: null,
      hostCityName: null,
      goals: ['city_tour', 'campus'],
      avatarUrl: null,
    },
  });
  assert.equal(authenticatedState.status, 'authenticated');
});

test('ApproximateLocationSchema rejects raw lat/lng coordinates', () => {
  const valid = shared.ApproximateLocationSchema.parse({
    city: 'Munich',
    districtOrCampus: 'Maxvorstadt / TUM Main Campus',
    roundedDistanceKm: 3,
  });
  assert.equal(valid.roundedDistanceKm, 3);

  assert.throws(() => {
    shared.ApproximateLocationSchema.parse({
      city: 'Munich',
      districtOrCampus: 'Maxvorstadt',
      roundedDistanceKm: 3,
      lat: 48.1497,
      lng: 11.5679,
    });
  });
});

test('KVKK/GDPR consent schema allows marketing refusal without blocking signup', () => {
  const parsed = shared.SignupConsentSubmissionSchema.parse({
    policy_version: '2026-11-v1',
    information_notice_read: true,
    location_matching_granted: true,
    marketing_granted: false,
    cross_border_transfer_granted: false,
  });
  assert.equal(parsed.marketing_granted, false);

  assert.throws(() => {
    shared.SignupConsentSubmissionSchema.parse({
      policy_version: '2026-11-v1',
      information_notice_read: false,
      location_matching_granted: false,
      marketing_granted: false,
      cross_border_transfer_granted: false,
    });
  });
});

test('mobile i18n en.json is valid and includes Studid attribution and consent keys', () => {
  const en = JSON.parse(readFileSync('apps/mobile/src/i18n/en.json', 'utf8'));
  assert.match(en.auth.studidAttribution, /Studid/);
  assert.ok(en.consents.informationNotice.length > 0);
  assert.ok(en.consents.marketing.length > 0);
  assert.ok(en.chat.sosButton.length > 0);
});
