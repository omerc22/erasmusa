import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  AvatarUploadResponseSchema,
  ConsentsResponseSchema,
  CURRENT_POLICY_VERSION,
  ProfileOnboardingResponseSchema,
  ProfileSettingsResponseSchema,
  ProfileUpdateResponseSchema,
  UNIVERSITY_CATALOG,
  type AvatarUploadResponse,
  type ConsentsResponse,
  type ConsentType,
  type DegreeLevel,
  type GoalInterest,
  type NameDisplayMode,
  type OnboardingDegreeLevel,
  type OnboardingGoal,
  type OnboardingNameVisibility,
  type ProfileOnboardingRequest,
  type ProfileOnboardingResponse,
  type ProfileSettingsResponse,
  type ProfileUpdateRequest,
  type ProfileUpdateResponse,
  type UpdateConsentsRequest,
} from '@erasmus/shared';
import { buildAuthState } from '../auth/auth.service.js';
import { AppHttpException } from '../common/app-error.js';
import {
  AuthRepository,
  type CreateConsentLogInput,
} from '../db/repositories/auth.repository.js';
import { ProfileRepository } from '../db/repositories/profile.repository.js';
import type { CoreConsentLogRow } from '../db/types.js';
import { PhoneEncryptionService } from '../security/phone-crypto.js';
import { AvatarSanitizerService } from './avatar-sanitizer.js';

const DEFAULT_POLICY_VERSION = CURRENT_POLICY_VERSION;

export function maskPhoneNumber(plaintextE164: string): string {
  const digitsOnly = plaintextE164.replace(/\D/g, '');
  if (digitsOnly.length <= 4) {
    return '••••';
  }
  const last4 = digitsOnly.slice(-4);
  const prefix = plaintextE164.startsWith('+')
    ? plaintextE164.slice(0, Math.min(3, plaintextE164.length - 4))
    : '';
  return prefix ? `${prefix} ••• ••• ${last4}` : `••• ${last4}`;
}

function buildConsentsResponse(
  rows: readonly CoreConsentLogRow[],
): ConsentsResponse {
  const byType = new Map<ConsentType, CoreConsentLogRow>();
  for (const row of rows) {
    const prev = byType.get(row.consent_type);
    if (
      prev === undefined ||
      row.timestamp.getTime() >= prev.timestamp.getTime()
    ) {
      byType.set(row.consent_type, row);
    }
  }

  const orderedTypes: readonly ConsentType[] = [
    'information_notice',
    'location_matching',
    'cross_border_transfer',
    'marketing',
  ];

  const latestPolicyVersion =
    byType.get('information_notice')?.policy_version ??
    rows[0]?.policy_version ??
    DEFAULT_POLICY_VERSION;

  const consents = orderedTypes.map((type) => {
    const entry = byType.get(type);
    return {
      consent_type: type,
      is_granted: entry?.is_granted ?? false,
      policy_version: entry?.policy_version ?? latestPolicyVersion,
      updated_at: entry ? entry.timestamp.toISOString() : null,
    };
  });

  return ConsentsResponseSchema.parse({
    policy_version: latestPolicyVersion,
    information_notice_read: byType.get('information_notice')?.is_granted ?? false,
    explicit_location_matching:
      byType.get('location_matching')?.is_granted ?? false,
    explicit_cross_border_transfer:
      byType.get('cross_border_transfer')?.is_granted ?? false,
    marketing_opt_in: byType.get('marketing')?.is_granted ?? false,
    consents,
  });
}

function mapDegreeLevel(level: OnboardingDegreeLevel): DegreeLevel {
  switch (level) {
    case 'undergraduate':
      return 'bachelor';
    case 'graduate':
      return 'master';
    case 'phd':
      return 'doctorate';
    case 'scholar':
      return 'exchange_other';
  }
}

function mapNameVisibility(mode: OnboardingNameVisibility): NameDisplayMode {
  switch (mode) {
    case 'full':
      return 'full';
    case 'first_only':
      return 'first';
    case 'initials':
      return 'initials';
  }
}

function mapGoals(goals: readonly OnboardingGoal[]): readonly GoalInterest[] {
  const mapped = new Set<GoalInterest>();
  for (const goal of goals) {
    switch (goal) {
      case 'city_tour':
      case 'public_transport':
        mapped.add('city_tour');
        break;
      case 'meet_new_people':
        mapped.add('social');
        break;
      case 'campus_orientation':
        mapped.add('campus');
        break;
      case 'healthcare_insurance':
        mapped.add('healthcare_info');
        break;
      case 'bureaucracy_permit':
      case 'housing_tips':
        mapped.add('bureaucracy');
        break;
    }
  }
  return [...mapped];
}

@Injectable()
export class ProfileService {
  constructor(
    @Inject(AuthRepository)
    private readonly authRepo: AuthRepository,
    @Inject(ProfileRepository)
    private readonly profileRepo: ProfileRepository,
    @Inject(PhoneEncryptionService)
    private readonly phoneCrypto: PhoneEncryptionService,
    @Inject(AvatarSanitizerService)
    private readonly avatarSanitizer: AvatarSanitizerService,
  ) {}

  async completeOnboarding(
    userId: string,
    input: ProfileOnboardingRequest,
  ): Promise<ProfileOnboardingResponse> {
    const user = await this.authRepo.findUserById(userId);
    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    if (!user.is_student_verified || user.university_id === null) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Student verification must be completed before profile setup.',
      );
    }

    const encryptedHomePhone = this.phoneCrypto.encryptPhone(
      input.homePhone,
      user.id,
    );
    const encryptedSecondaryPhone =
      input.secondaryEmergencyPhone != null
        ? this.phoneCrypto.encryptPhone(input.secondaryEmergencyPhone, user.id)
        : null;

    const existingProfile = await this.authRepo.findProfileByUserId(userId);
    const catalogHome = UNIVERSITY_CATALOG.find(
      (u) =>
        u.id === (input.homeUniversityId ?? user.university_id) ||
        u.name.toLowerCase() === input.homeUniversityName.trim().toLowerCase(),
    );
    const catalogHost =
      input.hostUniversityId || input.hostUniversityName
        ? UNIVERSITY_CATALOG.find(
            (u) =>
              (input.hostUniversityId && u.id === input.hostUniversityId) ||
              (input.hostUniversityName &&
                u.name.toLowerCase() ===
                  input.hostUniversityName.trim().toLowerCase()),
          ) ?? null
        : null;

    // Preserve DB adult age constraint (18..99) while supporting 17-65 input range safely
    const safeAge = Math.max(18, Math.min(99, input.age));

    const { updatedUser, savedProfile } =
      await this.profileRepo.withTransaction(async (tx) => {
        const profile = await this.profileRepo.upsertOnboardingProfile(
          {
            userId: user.id,
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            nameDisplayMode: mapNameVisibility(input.nameVisibility),
            age: safeAge,
            degreeLevel: mapDegreeLevel(input.degreeLevel),
            homeUniversityId:
              input.homeUniversityId ?? catalogHome?.id ?? user.university_id,
            homeUniversityName: input.homeUniversityName.trim(),
            homeCity: input.homeCity.trim(),
            hostUniversityId:
              input.hostUniversityId ?? catalogHost?.id ?? null,
            hostUniversityName: input.hostUniversityName?.trim() ?? null,
            hostCity: input.hostCity?.trim() ?? catalogHost?.city ?? null,
            goals: mapGoals(input.goals),
            languages: input.languages,
            homePhoneEncrypted: encryptedHomePhone,
            secondaryEmergencyPhoneEncrypted: encryptedSecondaryPhone,
            learningAgreementStatus:
              existingProfile?.learning_agreement_status ??
              (input.hostUniversityName ? 'confirmed' : 'deferred'),
          },
          tx,
        );

        const activated = await this.profileRepo.activateUserAccount(
          user.id,
          tx,
        );
        if (activated === null) {
          throw new AppHttpException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'Account cannot be activated in its current state.',
          );
        }

        return { updatedUser: activated, savedProfile: profile };
      });

    const authState = buildAuthState(updatedUser, savedProfile);

    return ProfileOnboardingResponseSchema.parse({
      completed: true,
      authState,
    });
  }

  async uploadAvatar(
    userId: string,
    fileBuffer: Buffer,
    mimeType: string,
  ): Promise<AvatarUploadResponse> {
    const user = await this.authRepo.findUserById(userId);
    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    const result = await this.avatarSanitizer.sanitizeAndStore(
      userId,
      fileBuffer,
      mimeType,
    );

    const existingProfile = await this.authRepo.findProfileByUserId(userId);
    if (existingProfile !== null) {
      await this.profileRepo.setAvatarStorageKey(userId, result.storageKey);
    }

    return AvatarUploadResponseSchema.parse({
      avatarUrl: result.avatarUrl,
      exifStripped: true,
    });
  }

  private safeDecryptAndMask(
    encrypted: string | null,
    userId: string,
  ): string | null {
    if (encrypted === null) {
      return null;
    }
    try {
      const plaintext = this.phoneCrypto.decryptPhone(encrypted, userId);
      return maskPhoneNumber(plaintext);
    } catch {
      return '••• ••••';
    }
  }

  async getProfileSettings(userId: string): Promise<ProfileSettingsResponse> {
    const [user, profile] = await Promise.all([
      this.authRepo.findUserById(userId),
      this.authRepo.findProfileByUserId(userId),
    ]);

    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    if (profile === null) {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Profile setup has not been completed yet.',
      );
    }

    const homePhoneMasked =
      this.safeDecryptAndMask(profile.home_phone_encrypted, user.id) ??
      '••• ••••';
    const secondaryEmergencyPhoneMasked = this.safeDecryptAndMask(
      profile.secondary_emergency_phone_encrypted,
      user.id,
    );

    return ProfileSettingsResponseSchema.parse({
      authState: buildAuthState(user, profile),
      approximateDistrict: profile.approximate_district,
      homePhoneMasked,
      secondaryEmergencyPhoneMasked,
      languages: [...profile.languages],
    });
  }

  async updateProfile(
    userId: string,
    input: ProfileUpdateRequest,
  ): Promise<ProfileUpdateResponse> {
    const [user, existingProfile] = await Promise.all([
      this.authRepo.findUserById(userId),
      this.authRepo.findProfileByUserId(userId),
    ]);

    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    if (
      user.account_status === 'banned' ||
      user.account_status === 'suspended'
    ) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_RESTRICTED',
        'This account is currently restricted.',
      );
    }

    if (existingProfile === null) {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Profile setup must be completed before editing profile details.',
      );
    }

    let currentHomePlaintext: string | null = null;
    let currentSecondaryPlaintext: string | null = null;
    try {
      currentHomePlaintext = this.phoneCrypto.decryptPhone(
        existingProfile.home_phone_encrypted,
        user.id,
      );
    } catch {
      currentHomePlaintext = null;
    }
    if (existingProfile.secondary_emergency_phone_encrypted !== null) {
      try {
        currentSecondaryPlaintext = this.phoneCrypto.decryptPhone(
          existingProfile.secondary_emergency_phone_encrypted,
          user.id,
        );
      } catch {
        currentSecondaryPlaintext = null;
      }
    }

    const effectiveHomePlaintext = input.home_phone ?? currentHomePlaintext;
    const effectiveSecondaryPlaintext =
      input.secondary_emergency_phone !== undefined
        ? input.secondary_emergency_phone
        : currentSecondaryPlaintext;

    if (
      effectiveHomePlaintext !== null &&
      effectiveSecondaryPlaintext !== null &&
      effectiveHomePlaintext === effectiveSecondaryPlaintext
    ) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Backup emergency phone must differ from primary phone.',
        {
          secondary_emergency_phone: [
            'Backup emergency phone must differ from primary phone.',
          ],
        },
      );
    }

    const nextHomeEncrypted =
      input.home_phone !== undefined
        ? this.phoneCrypto.encryptPhone(input.home_phone, user.id)
        : existingProfile.home_phone_encrypted;

    const nextSecondaryEncrypted =
      input.secondary_emergency_phone === undefined
        ? existingProfile.secondary_emergency_phone_encrypted
        : input.secondary_emergency_phone === null
          ? null
          : this.phoneCrypto.encryptPhone(
              input.secondary_emergency_phone,
              user.id,
            );

    const nextGoals =
      input.goals !== undefined
        ? Array.from(new Set(input.goals))
        : [...existingProfile.goals];

    const nextDistrict =
      input.approximate_district !== undefined
        ? input.approximate_district
        : existingProfile.approximate_district;

    const nextNameDisplayMode =
      input.name_visibility !== undefined
        ? mapNameVisibility(input.name_visibility)
        : existingProfile.name_display_mode;

    const nextLanguages =
      input.languages !== undefined
        ? Array.from(new Set(input.languages))
        : [...existingProfile.languages];

    const updatedProfile = await this.profileRepo.updateEditableProfile({
      userId: user.id,
      goals: nextGoals,
      approximateDistrict: nextDistrict,
      nameDisplayMode: nextNameDisplayMode,
      homePhoneEncrypted: nextHomeEncrypted,
      secondaryEmergencyPhoneEncrypted: nextSecondaryEncrypted,
      languages: nextLanguages,
    });

    if (updatedProfile === null) {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Profile not found.',
      );
    }

    const homePhoneMasked =
      effectiveHomePlaintext !== null
        ? maskPhoneNumber(effectiveHomePlaintext)
        : (this.safeDecryptAndMask(
            updatedProfile.home_phone_encrypted,
            user.id,
          ) ?? '••• ••••');

    const secondaryEmergencyPhoneMasked =
      effectiveSecondaryPlaintext !== null
        ? maskPhoneNumber(effectiveSecondaryPlaintext)
        : this.safeDecryptAndMask(
            updatedProfile.secondary_emergency_phone_encrypted,
            user.id,
          );

    return ProfileUpdateResponseSchema.parse({
      updated: true,
      authState: buildAuthState(user, updatedProfile),
      approximateDistrict: updatedProfile.approximate_district,
      homePhoneMasked,
      secondaryEmergencyPhoneMasked,
      languages: [...updatedProfile.languages],
    });
  }

  async getConsents(userId: string): Promise<ConsentsResponse> {
    const user = await this.authRepo.findUserById(userId);
    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    const rows = await this.profileRepo.findLatestConsentsByUserId(user.id);
    return buildConsentsResponse(rows);
  }

  async updateConsents(
    userId: string,
    input: UpdateConsentsRequest,
  ): Promise<ConsentsResponse> {
    const user = await this.authRepo.findUserById(userId);
    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    if (
      user.account_status === 'banned' ||
      user.account_status === 'suspended'
    ) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_RESTRICTED',
        'This account is currently restricted.',
      );
    }

    const entries: CreateConsentLogInput[] = [];
    if (input.marketing_opt_in !== undefined) {
      entries.push({
        userId: user.id,
        consentType: 'marketing',
        policyVersion: input.policy_version,
        isGranted: input.marketing_opt_in,
      });
    }
    if (input.explicit_location_matching !== undefined) {
      entries.push({
        userId: user.id,
        consentType: 'location_matching',
        policyVersion: input.policy_version,
        isGranted: input.explicit_location_matching,
      });
    }
    if (input.explicit_cross_border_transfer !== undefined) {
      entries.push({
        userId: user.id,
        consentType: 'cross_border_transfer',
        policyVersion: input.policy_version,
        isGranted: input.explicit_cross_border_transfer,
      });
    }

    const latestRows = await this.profileRepo.withTransaction(async (tx) => {
      if (entries.length > 0) {
        await this.authRepo.insertConsentLogs(entries, tx);
      }
      return this.profileRepo.findLatestConsentsByUserId(user.id, tx);
    });

    return buildConsentsResponse(latestRows);
  }
}
