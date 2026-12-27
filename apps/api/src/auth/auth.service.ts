import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import {
  AuthStateSchema,
  DeleteAccountResponseSchema,
  ForgotPasswordResponseSchema,
  LoginResponseSchema,
  LogoutResponseSchema,
  RefreshResponseSchema,
  RegisterResponseSchema,
  ResetPasswordResponseSchema,
  type AuthState,
  type DeleteAccountResponse,
  type ForgotPasswordRequest,
  type ForgotPasswordResponse,
  type LoginRequest,
  type LoginResponse,
  type LogoutRequest,
  type LogoutResponse,
  type OnboardingStep,
  type RefreshRequest,
  type RefreshResponse,
  type RegisterRequest,
  type RegisterResponse,
  type ResetPasswordRequest,
  type ResetPasswordResponse,
} from '@erasmus/shared';
import { AppHttpException } from '../common/app-error.js';
import { AuthRepository } from '../db/repositories/auth.repository.js';
import type { CoreUserProfileRow, CoreUserRow } from '../db/types.js';
import { MailerService } from '../lib/mailer.js';
import { PasswordService } from '../security/password.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../security/storage.port.js';
import { resolvePublicAvatarUrl } from '../profile/avatar-sanitizer.js';
import { TokenService } from '../security/tokens.js';

function isPgUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  return error.code === '23505';
}

function resolveNextOnboardingStep(
  user: CoreUserRow,
  profile: CoreUserProfileRow | null,
): OnboardingStep {
  if (user.role === null) {
    return 'role_selection';
  }
  if (profile === null) {
    return user.role === 'incoming' ? 'learning_agreement' : 'profile_setup';
  }
  return 'consents';
}

export function buildAuthState(
  user: CoreUserRow,
  profile: CoreUserProfileRow | null,
): AuthState {
  if (user.account_status === 'pending_edu_verification') {
    return AuthStateSchema.parse({ status: 'pending_edu_verification' });
  }

  if (user.account_status === 'onboarding' && user.email !== null) {
    return AuthStateSchema.parse({
      status: 'onboarding',
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        is_student_verified: user.is_student_verified,
        university_id: user.university_id,
        verified_at: user.verified_at ? user.verified_at.toISOString() : null,
        homeUniversityName: profile?.home_university_name ?? null,
        homeCityName: profile?.home_city ?? null,
        hostUniversityId: profile?.host_university_id ?? null,
        hostUniversityName: profile?.host_university_name ?? null,
        hostCityName: profile?.host_city ?? null,
        learningAgreementDeferred:
          profile === null
            ? true
            : profile.learning_agreement_status === 'deferred',
        nextOnboardingStep: resolveNextOnboardingStep(user, profile),
      },
    });
  }

  if (
    user.account_status === 'active' &&
    user.email !== null &&
    user.role !== null &&
    user.is_student_verified &&
    user.university_id !== null &&
    user.verified_at !== null &&
    profile !== null &&
    profile.home_university_id !== null &&
    profile.goals.length >= 1
  ) {
    return AuthStateSchema.parse({
      status: 'authenticated',
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        is_student_verified: true,
        university_id: user.university_id,
        verified_at: user.verified_at.toISOString(),
        firstName: profile.first_name,
        lastName: profile.last_name,
        nameDisplayMode: profile.name_display_mode,
        age: profile.age,
        degreeLevel: profile.degree_level,
        homeUniversityId: profile.home_university_id,
        homeUniversityName: profile.home_university_name,
        homeCityName: profile.home_city,
        hostUniversityId: profile.host_university_id,
        hostUniversityName: profile.host_university_name,
        hostCityName: profile.host_city,
        goals: profile.goals,
        avatarUrl:
          profile.avatar_storage_key !== null
            ? resolvePublicAvatarUrl(profile.avatar_storage_key)
            : null,
      },
    });
  }

  return AuthStateSchema.parse({ status: 'unauthenticated' });
}

interface PasswordResetEntry {
  readonly userId: string;
  readonly codeDigest: Buffer;
  readonly expiresAtMs: number;
  attempts: number;
}

const PASSWORD_RESET_TTL_MINUTES = 15;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;

function hashResetCode(normalizedEmail: string, code: string): Buffer {
  return createHash('sha256')
    .update(`erasmusa-reset:${normalizedEmail}:${code}`, 'utf8')
    .digest();
}

@Injectable()
export class AuthService {
  private readonly resetCodes = new Map<string, PasswordResetEntry>();

  constructor(
    @Inject(AuthRepository)
    private readonly authRepo: AuthRepository,
    @Inject(PasswordService)
    private readonly passwordService: PasswordService,
    @Inject(TokenService)
    private readonly tokenService: TokenService,
    @Inject(OBJECT_STORAGE_PORT)
    private readonly objectStorage: ObjectStoragePort,
    @Optional()
    @Inject(MailerService)
    private readonly mailer?: MailerService,
  ) {}

  /**
   * Registers a new student account and writes immutable KVKK/GDPR consent rows
   * into `core.consent_logs` inside a single PostgreSQL transaction.
   * Declining `marketing_opt_in` never blocks registration.
   */
  async register(input: RegisterRequest): Promise<RegisterResponse> {
    const existing = await this.authRepo.findUserByEmail(input.email);
    if (existing !== null) {
      throw new AppHttpException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'An account with this student email already exists.',
      );
    }

    const passwordHash = await this.passwordService.hashPassword(
      input.password,
    );
    const refreshBundle = this.tokenService.generateRefreshToken();
    const familyId = randomUUID();

    let createdUser: CoreUserRow;
    try {
      createdUser = await this.authRepo.withTransaction(async (tx) => {
        const user = await this.authRepo.createUser(
          {
            email: input.email,
            passwordHash,
            role: input.role,
          },
          tx,
        );

        await this.authRepo.insertConsentLogs(
          [
            {
              userId: user.id,
              consentType: 'information_notice',
              policyVersion: input.policy_version,
              isGranted: input.privacy_notice_read,
            },
            {
              userId: user.id,
              consentType: 'location_matching',
              policyVersion: input.policy_version,
              isGranted: input.explicit_location_matching,
            },
            {
              userId: user.id,
              consentType: 'cross_border_transfer',
              policyVersion: input.policy_version,
              isGranted: input.explicit_cross_border_transfer,
            },
            {
              userId: user.id,
              consentType: 'marketing',
              policyVersion: input.policy_version,
              isGranted: input.marketing_opt_in,
            },
          ],
          tx,
        );

        await this.authRepo.insertRefreshToken(
          {
            userId: user.id,
            familyId,
            tokenHash: refreshBundle.tokenHash,
            expiresAt: refreshBundle.expiresAt,
          },
          tx,
        );

        return user;
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new AppHttpException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'An account with this student email already exists.',
        );
      }
      throw error;
    }

    const access = this.tokenService.signAccessToken(
      createdUser.id,
      createdUser.role,
    );

    return RegisterResponseSchema.parse({
      userId: createdUser.id,
      role: input.role,
      authState: buildAuthState(createdUser, null),
      accessToken: access.accessToken,
      refreshToken: refreshBundle.rawToken,
      expiresInSeconds: access.expiresInSeconds,
    });
  }

  /**
   * Authenticates student credentials and issues a short-lived 15m Access JWT
   * plus a new hashed Refresh Token family in `core.refresh_tokens`.
   */
  async login(input: LoginRequest): Promise<LoginResponse> {
    const user = await this.authRepo.findUserByEmail(input.email);

    if (
      user === null ||
      user.account_status === 'deleted' ||
      user.password_hash === null
    ) {
      await this.passwordService.verifyAgainstDummy(input.password);
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Invalid email or password.',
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

    const validPassword = await this.passwordService.verifyPassword(
      user.password_hash,
      input.password,
    );
    if (!validPassword) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Invalid email or password.',
      );
    }

    const refreshBundle = this.tokenService.generateRefreshToken();
    const familyId = randomUUID();

    await this.authRepo.withTransaction(async (tx) => {
      await this.authRepo.insertRefreshToken(
        {
          userId: user.id,
          familyId,
          tokenHash: refreshBundle.tokenHash,
          expiresAt: refreshBundle.expiresAt,
        },
        tx,
      );
    });

    const profile = await this.authRepo.findProfileByUserId(user.id);
    const access = this.tokenService.signAccessToken(user.id, user.role);

    return LoginResponseSchema.parse({
      userId: user.id,
      role: user.role,
      authState: buildAuthState(user, profile),
      accessToken: access.accessToken,
      refreshToken: refreshBundle.rawToken,
      expiresInSeconds: access.expiresInSeconds,
    });
  }

  /**
   * Rotates a valid Refresh Token inside a transaction.
   * Reuse of an already-revoked token immediately revokes the entire token family.
   */
  async refresh(input: RefreshRequest): Promise<RefreshResponse> {
    const incomingHash = this.tokenService.hashRefreshToken(input.refreshToken);
    const now = new Date();

    const rotationOutcome = await this.authRepo.withTransaction(async (tx) => {
      const tokenRow = await this.authRepo.findRefreshTokenForUpdate(
        incomingHash,
        tx,
      );

      if (tokenRow === null) {
        return { kind: 'invalid' as const };
      }

      if (tokenRow.revoked_at !== null) {
        // Token reuse detected — revoke entire family to contain compromise.
        await this.authRepo.revokeRefreshTokenFamily(tokenRow.family_id, tx);
        return { kind: 'reused' as const };
      }

      if (tokenRow.expires_at.getTime() <= now.getTime()) {
        await this.authRepo.revokeRefreshTokenFamily(tokenRow.family_id, tx);
        return { kind: 'expired' as const };
      }

      const user = await this.authRepo.findUserById(tokenRow.user_id, tx);
      if (user === null || user.account_status === 'deleted') {
        await this.authRepo.revokeRefreshTokenFamily(tokenRow.family_id, tx);
        return { kind: 'invalid' as const };
      }

      if (
        user.account_status === 'banned' ||
        user.account_status === 'suspended'
      ) {
        await this.authRepo.revokeRefreshTokenFamily(tokenRow.family_id, tx);
        return { kind: 'restricted' as const };
      }

      const nextRefresh = this.tokenService.generateRefreshToken(now);
      const inserted = await this.authRepo.insertRefreshToken(
        {
          userId: user.id,
          familyId: tokenRow.family_id,
          tokenHash: nextRefresh.tokenHash,
          expiresAt: nextRefresh.expiresAt,
        },
        tx,
      );

      await this.authRepo.markRefreshTokenRotated(tokenRow.id, inserted.id, tx);

      return {
        kind: 'rotated' as const,
        user,
        nextRefreshToken: nextRefresh.rawToken,
      };
    });

    if (rotationOutcome.kind === 'restricted') {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_RESTRICTED',
        'This account is currently restricted.',
      );
    }

    if (rotationOutcome.kind !== 'rotated') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Refresh token is invalid or has expired.',
      );
    }

    const access = this.tokenService.signAccessToken(
      rotationOutcome.user.id,
      rotationOutcome.user.role,
    );

    return RefreshResponseSchema.parse({
      accessToken: access.accessToken,
      refreshToken: rotationOutcome.nextRefreshToken,
      expiresInSeconds: access.expiresInSeconds,
    });
  }

  /**
   * Revokes the refresh token family on logout.
   */
  async logout(input: LogoutRequest): Promise<LogoutResponse> {
    const incomingHash = this.tokenService.hashRefreshToken(input.refreshToken);

    await this.authRepo.withTransaction(async (tx) => {
      const tokenRow = await this.authRepo.findRefreshTokenForUpdate(
        incomingHash,
        tx,
      );
      if (tokenRow !== null) {
        await this.authRepo.revokeRefreshTokenFamily(tokenRow.family_id, tx);
      }
    });

    return LogoutResponseSchema.parse({ revoked: true });
  }

  /**
   * Sends a 6-digit password reset code via SMTP without leaking account existence.
   */
  async forgotPassword(
    input: ForgotPasswordRequest,
  ): Promise<ForgotPasswordResponse> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.authRepo.findUserByEmail(normalizedEmail);

    if (
      user !== null &&
      user.account_status !== 'deleted' &&
      user.account_status !== 'suspended'
    ) {
      const code = String(randomInt(100000, 1000000));
      this.resetCodes.set(normalizedEmail, {
        userId: user.id,
        codeDigest: hashResetCode(normalizedEmail, code),
        expiresAtMs: Date.now() + PASSWORD_RESET_TTL_MINUTES * 60_000,
        attempts: 0,
      });

      if (this.mailer !== undefined) {
        await this.mailer
          .sendPasswordResetCode({
            to: normalizedEmail,
            resetCode: code,
            expiresMinutes: PASSWORD_RESET_TTL_MINUTES,
          })
          .catch(() => undefined);
      }
    }

    return ForgotPasswordResponseSchema.parse({ sent: true });
  }

  /**
   * Verifies the 6-digit reset code, updates Argon2id password hash, and revokes all refresh tokens.
   */
  async resetPassword(
    input: ResetPasswordRequest,
  ): Promise<ResetPasswordResponse> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const entry = this.resetCodes.get(normalizedEmail);

    if (entry === undefined || entry.expiresAtMs <= Date.now()) {
      this.resetCodes.delete(normalizedEmail);
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Reset code is invalid or has expired.',
      );
    }

    entry.attempts += 1;
    if (entry.attempts > PASSWORD_RESET_MAX_ATTEMPTS) {
      this.resetCodes.delete(normalizedEmail);
      throw new AppHttpException(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMITED',
        'Too many invalid reset attempts. Request a new code.',
      );
    }

    const incomingDigest = hashResetCode(normalizedEmail, input.code);
    const valid =
      incomingDigest.byteLength === entry.codeDigest.byteLength &&
      timingSafeEqual(incomingDigest, entry.codeDigest);

    if (!valid) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Reset code is invalid or has expired.',
      );
    }

    const nextHash = await this.passwordService.hashPassword(input.newPassword);
    await this.authRepo.withTransaction(async (tx) => {
      await this.authRepo.updatePasswordHash(entry.userId, nextHash, tx);
      await this.authRepo.revokeAllRefreshTokensForUser(entry.userId, tx);
    });

    this.resetCodes.delete(normalizedEmail);
    return ResetPasswordResponseSchema.parse({ reset: true });
  }

  /**
   * Real Hard Delete / Anonymization transaction (KVKK / GDPR).
   * Purges profile, refresh tokens, push tokens, storage avatar, and PII in `core.users`.
   */
  async deleteAccount(userId: string): Promise<DeleteAccountResponse> {
    const deletion = await this.authRepo.withTransaction((tx) =>
      this.authRepo.hardDeleteAccount(userId, tx),
    );

    if (deletion === null) {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Account not found or already deleted.',
      );
    }

    if (deletion.avatarStorageKey !== null) {
      await this.objectStorage.deleteObject(deletion.avatarStorageKey);
    }

    return DeleteAccountResponseSchema.parse({
      deleted: true,
      deletedAt: deletion.deletedAt.toISOString(),
    });
  }
}
