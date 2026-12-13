import { z } from 'zod';

export const UuidSchema = z.uuid();
export type Uuid = z.infer<typeof UuidSchema>;

export const IsoDateTimeSchema = z.iso.datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

export const EmailSchema = z.email().trim().toLowerCase().max(254);
export type Email = z.infer<typeof EmailSchema>;

/**
 * E.164 international phone number format (e.g. +4915123456789).
 * Stored encrypted/restricted server-side; never logged or publicly projected.
 */
export const PhoneE164Schema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{6,14}$/, 'Phone number must be in valid E.164 format.');
export type PhoneE164 = z.infer<typeof PhoneE164Schema>;

export const LocaleCodeSchema = z.enum(['en']);
export type LocaleCode = z.infer<typeof LocaleCodeSchema>;

export const UserRoleSchema = z.enum(['incoming', 'local_buddy']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const DegreeLevelSchema = z.enum([
  'bachelor',
  'master',
  'doctorate',
  'exchange_other',
]);
export type DegreeLevel = z.infer<typeof DegreeLevelSchema>;

export const GoalInterestSchema = z.enum([
  'city_tour',
  'healthcare_info',
  'campus',
  'social',
  'bureaucracy',
  'academic',
]);
export type GoalInterest = z.infer<typeof GoalInterestSchema>;

/**
 * Privacy setting controlling how a user's name appears on match cards.
 */
export const NameDisplayModeSchema = z.enum(['full', 'first', 'initials']);
export type NameDisplayMode = z.infer<typeof NameDisplayModeSchema>;

export const AdultAgeSchema = z.number().int().min(18).max(99);

export const PaginationQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const PaginationMetaSchema = z.strictObject({
  nextCursor: z.string().min(1).nullable(),
  hasMore: z.boolean(),
});
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;
