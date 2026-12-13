import { z } from 'zod';
import { AuthStateSchema } from './auth.js';
import {
  GoalInterestSchema,
  PhoneE164Schema,
  UuidSchema,
} from './primitives.js';

export const OnboardingDegreeLevelSchema = z.enum([
  'undergraduate',
  'graduate',
  'phd',
  'scholar',
]);
export type OnboardingDegreeLevel = z.infer<typeof OnboardingDegreeLevelSchema>;

export const OnboardingNameVisibilitySchema = z.enum([
  'full',
  'first_only',
  'initials',
]);
export type OnboardingNameVisibility = z.infer<
  typeof OnboardingNameVisibilitySchema
>;

export const OnboardingGoalSchema = z.enum([
  'city_tour',
  'meet_new_people',
  'campus_orientation',
  'healthcare_insurance',
  'bureaucracy_permit',
  'housing_tips',
  'public_transport',
]);
export type OnboardingGoal = z.infer<typeof OnboardingGoalSchema>;

export const UniversitySearchItemSchema = z.strictObject({
  id: UuidSchema,
  name: z.string().min(1).max(160),
  erasmus_code: z.string().min(4).max(24),
  city: z.string().min(1).max(120),
  country: z.string().min(1).max(120),
  domain: z.string().min(1).max(160),
});
export type UniversitySearchItem = z.infer<typeof UniversitySearchItemSchema>;

export const UniversitySearchResponseSchema = z.strictObject({
  items: z.array(UniversitySearchItemSchema),
  total: z.number().int().min(0),
});
export type UniversitySearchResponse = z.infer<
  typeof UniversitySearchResponseSchema
>;

/**
 * PUT /api/v1/profile/onboarding
 */
export const ProfileOnboardingRequestSchema = z
  .strictObject({
    firstName: z.string().trim().min(1, 'First name is required.').max(80),
    lastName: z.string().trim().min(1, 'Last name is required.').max(80),
    homePhone: PhoneE164Schema,
    secondaryEmergencyPhone: PhoneE164Schema.nullable().optional(),
    homeCity: z.string().trim().min(2, 'Home city is required.').max(120),
    homeUniversityId: UuidSchema.nullable().optional(),
    homeUniversityName: z
      .string()
      .trim()
      .min(2, 'Home university is required.')
      .max(160),
    hostCity: z.string().trim().min(2).max(120).nullable().optional(),
    hostUniversityId: UuidSchema.nullable().optional(),
    hostUniversityName: z.string().trim().min(2).max(160).nullable().optional(),
    degreeLevel: OnboardingDegreeLevelSchema,
    age: z.coerce.number().int().min(17).max(65),
    goals: z
      .array(OnboardingGoalSchema)
      .min(1, 'Select at least one goal or interest.')
      .max(6, 'Select up to 6 goals.'),
    nameVisibility: OnboardingNameVisibilitySchema,
    languages: z
      .array(z.string().trim().min(2).max(16))
      .min(1)
      .max(10)
      .default(['en']),
  })
  .refine(
    (data) =>
      data.secondaryEmergencyPhone === undefined ||
      data.secondaryEmergencyPhone === null ||
      data.secondaryEmergencyPhone !== data.homePhone,
    {
      message: 'Secondary emergency phone must differ from home phone.',
      path: ['secondaryEmergencyPhone'],
    },
  );
export type ProfileOnboardingRequest = z.infer<
  typeof ProfileOnboardingRequestSchema
>;

export const ProfileOnboardingResponseSchema = z.strictObject({
  completed: z.literal(true),
  authState: AuthStateSchema,
});
export type ProfileOnboardingResponse = z.infer<
  typeof ProfileOnboardingResponseSchema
>;

export const AvatarUploadResponseSchema = z.strictObject({
  avatarUrl: z.url(),
  exifStripped: z.literal(true),
});
export type AvatarUploadResponse = z.infer<typeof AvatarUploadResponseSchema>;

/**
 * GET /api/v1/profile
 */
export const ProfileSettingsResponseSchema = z.strictObject({
  authState: AuthStateSchema,
  approximateDistrict: z.string().max(160).nullable(),
  homePhoneMasked: z.string().min(1).max(32),
  secondaryEmergencyPhoneMasked: z.string().min(1).max(32).nullable(),
  languages: z.array(z.string().min(2).max(16)).min(1).max(10),
});
export type ProfileSettingsResponse = z.infer<
  typeof ProfileSettingsResponseSchema
>;

/**
 * PATCH /api/v1/profile
 */
export const ProfileUpdateRequestSchema = z
  .strictObject({
    goals: z
      .array(GoalInterestSchema)
      .min(1, 'Select at least one interest.')
      .max(6, 'Select up to 6 interests.')
      .optional(),
    approximate_district: z
      .string()
      .trim()
      .max(160)
      .nullable()
      .optional()
      .transform((value) => {
        if (value === undefined) return undefined;
        if (value === null || value.length === 0) return null;
        return value;
      }),
    name_visibility: OnboardingNameVisibilitySchema.optional(),
    home_phone: PhoneE164Schema.optional(),
    secondary_emergency_phone: PhoneE164Schema.nullable().optional(),
    languages: z
      .array(z.string().trim().min(2).max(16))
      .min(1)
      .max(10)
      .optional(),
  })
  .refine(
    (data) =>
      data.goals !== undefined ||
      data.approximate_district !== undefined ||
      data.name_visibility !== undefined ||
      data.home_phone !== undefined ||
      data.secondary_emergency_phone !== undefined ||
      data.languages !== undefined,
    {
      message: 'Provide at least one profile field to update.',
    },
  )
  .refine(
    (data) =>
      data.home_phone === undefined ||
      data.secondary_emergency_phone === undefined ||
      data.secondary_emergency_phone === null ||
      data.home_phone !== data.secondary_emergency_phone,
    {
      message: 'Backup emergency phone must differ from primary phone.',
      path: ['secondary_emergency_phone'],
    },
  );
export type ProfileUpdateInput = z.input<typeof ProfileUpdateRequestSchema>;
export type ProfileUpdateRequest = z.infer<typeof ProfileUpdateRequestSchema>;

export const ProfileUpdateResponseSchema = z.strictObject({
  updated: z.literal(true),
  authState: AuthStateSchema,
  approximateDistrict: z.string().max(160).nullable(),
  homePhoneMasked: z.string().min(1).max(32),
  secondaryEmergencyPhoneMasked: z.string().min(1).max(32).nullable(),
  languages: z.array(z.string().min(2).max(16)).min(1).max(10),
});
export type ProfileUpdateResponse = z.infer<typeof ProfileUpdateResponseSchema>;
