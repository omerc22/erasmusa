import { randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ApiEnvironment } from '@erasmus/config';
import {
  STUDID_ATTRIBUTION,
  StudidCallbackResponseSchema,
  StudidStartResponseSchema,
  StudidStatusResponseSchema,
  UNIVERSITY_CATALOG,
  type StudidCallbackQuery,
  type StudidCallbackResponse,
  type StudidStartRequest,
  type StudidStartResponse,
  type StudidStatusResponse,
  type VerificationClientPlatform,
} from '@erasmus/shared';
import { buildAuthState } from '../auth/auth.service.js';
import { AppHttpException } from '../common/app-error.js';
import { API_CONFIG_TOKEN } from '../db/rds-pool.js';
import { AuthRepository } from '../db/repositories/auth.repository.js';
import {
  OnboardingRepository,
  type StudidVerificationRow,
} from '../db/repositories/onboarding.repository.js';
import type { CoreUserRow } from '../db/types.js';
import { resolveInstitutionMetadata } from './entity-mapper.js';
import { StudidSecretCryptoService } from './secret-token-crypto.js';
import {
  StudidProxyClient,
  type StudidSessionObject,
} from './studid.client.js';

const START_COOLDOWN_MS = 15_000;
const MIN_POLL_INTERVAL_MS = 2_000;
const STUDID_LINK_VALIDITY_MS = 30 * 60_000; // 30 minutes per Studid spec
const STUDID_SESSION_VALIDITY_MS = 60 * 60_000; // 60 minutes per Studid spec

export interface CallbackOutcomeWithTarget {
  readonly payload: StudidCallbackResponse;
  readonly targetPlatform: VerificationClientPlatform;
}

/**
 * Evaluates Studid's `session` object per Studid v2 specification (`llms.txt` & `/guide`):
 * 1. Always reject `session.test !== false` (test IdPs carry no academic verification).
 * 2. When the institution releases `affiliations` (`affiliations.length > 0`), strictly
 *    require `student` (rejecting `faculty`, `staff`, `alum`, `employee`, etc.).
 * 3. When `affiliations` is empty (`[]`), the IdP withholds `eduPersonScopedAffiliation`
 *    because Studid is not a REFEDS R&S SP (e.g. YETKIM / Istanbul University); Studid
 *    explicitly documents that an empty `affiliations` array on a live IdP is a valid
 *    institutional authentication, not a failed login.
 */
export function hasQualifyingStudentAffiliation(
  session: StudidSessionObject,
): boolean {
  if (session.test !== false) {
    return false;
  }
  if (session.affiliations.length === 0) {
    return true;
  }
  return session.affiliations.some((raw) => {
    const normalized = raw.trim().toLowerCase();
    return normalized === 'student' || normalized.startsWith('student@');
  });
}

@Injectable()
export class StudidVerificationService {
  private readonly lastStartByUser = new Map<string, number>();
  private readonly lastPollByVerification = new Map<string, number>();

  constructor(
    @Inject(API_CONFIG_TOKEN)
    private readonly config: ApiEnvironment,
    @Inject(AuthRepository)
    private readonly authRepo: AuthRepository,
    @Inject(OnboardingRepository)
    private readonly onboardingRepo: OnboardingRepository,
    @Inject(StudidProxyClient)
    private readonly studidClient: StudidProxyClient,
    @Inject(StudidSecretCryptoService)
    private readonly secretCrypto: StudidSecretCryptoService,
  ) {}

  private computeCooldownSeconds(userId: string, nowMs: number): number {
    const lastStart = this.lastStartByUser.get(userId);
    if (lastStart === undefined) {
      return 0;
    }
    const remainingMs = lastStart + START_COOLDOWN_MS - nowMs;
    return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
  }

  private resolveBackendCallbackBaseUrl(requestOrigin?: string): string {
    if (this.config.STUDID_CALLBACK_URL !== undefined) {
      return this.config.STUDID_CALLBACK_URL;
    }
    if (requestOrigin !== undefined) {
      return `${requestOrigin.replace(/\/+$/, '')}/api/v1/verification/studid/callback`;
    }
    return `http://localhost:${this.config.PORT}/api/v1/verification/studid/callback`;
  }

  buildClientRedirectUrl(
    targetPlatform: VerificationClientPlatform,
    verificationId: string,
    status: string,
  ): string {
    const base =
      targetPlatform === 'web'
        ? this.config.STUDID_WEB_RETURN_URL
        : this.config.STUDID_MOBILE_RETURN_URL;
    const separator = base.includes('?') ? '&' : '?';
    return `${base}${separator}verificationId=${encodeURIComponent(verificationId)}&status=${encodeURIComponent(status)}`;
  }

  /**
   * Step 1–3: Generates 32-byte hex `secretToken`, creates Studid v2 verification
   * session (`POST /v2/auth/verification`), stores encrypted token & hashed state
   * bound to `userId`, and returns `authorizationUrl` (`link`) — NEVER `secretToken`.
   */
  async start(
    userId: string,
    input: StudidStartRequest,
    requestOrigin?: string,
  ): Promise<StudidStartResponse> {
    const user = await this.authRepo.findUserById(userId);
    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    if (user.is_student_verified) {
      throw new AppHttpException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Student status is already verified for this account.',
      );
    }

    const nowMs = Date.now();
    const cooldown = this.computeCooldownSeconds(userId, nowMs);
    if (cooldown > 0) {
      throw new AppHttpException(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMITED',
        `Please wait ${cooldown} seconds before starting a new verification session.`,
      );
    }

    const secretToken = randomBytes(32).toString('hex');
    const callbackState = randomBytes(24).toString('hex');
    const callbackUrl = new URL(
      this.resolveBackendCallbackBaseUrl(requestOrigin),
    );
    callbackUrl.searchParams.set('state', callbackState);

    const effectiveRole = user.role ?? 'incoming';
    const requestStartedMs = Date.now();

    let created;
    try {
      created = await this.studidClient.createVerification({
        secretToken,
        redirectUrl: callbackUrl.toString(),
        serviceName: this.config.STUDID_SERVICE_NAME,
      });
    } catch (error) {
      await this.onboardingRepo.recordVerificationMetric({
        role: effectiveRole,
        outcome: 'failed',
        universityId: null,
        durationMs: Date.now() - requestStartedMs,
      });
      throw error;
    }

    const linkExpiresAt = new Date(nowMs + STUDID_LINK_VALIDITY_MS);
    const expiresAt = new Date(nowMs + STUDID_SESSION_VALIDITY_MS);
    const encryptedToken = this.secretCrypto.encryptSecretToken(
      secretToken,
      created.id,
    );
    const callbackStateHash = this.secretCrypto.hashCallbackState(callbackState);

    await this.onboardingRepo.withTransaction(async (tx) => {
      await this.onboardingRepo.insertStudidVerification(
        {
          verificationId: created.id,
          userId: user.id,
          secretTokenEncrypted: encryptedToken,
          callbackStateHash,
          targetPlatform: input.platform,
          linkExpiresAt,
          expiresAt,
        },
        tx,
      );

      await this.onboardingRepo.recordVerificationMetric(
        {
          role: effectiveRole,
          outcome: 'initiated',
          universityId: null,
          durationMs: Date.now() - requestStartedMs,
        },
        tx,
      );
    });

    this.lastStartByUser.set(userId, nowMs);

    return StudidStartResponseSchema.parse({
      verificationId: created.id,
      authorizationUrl: created.link,
      provider: 'studid',
      attribution: STUDID_ATTRIBUTION,
      linkExpiresAt: linkExpiresAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      resendCooldownSeconds: Math.ceil(START_COOLDOWN_MS / 1000),
    });
  }

  /**
   * Step 4–6 (Callback): Validates one-time callback `state` + `verificationId`,
   * enforces expiry & anti-replay, queries `GET /v2/auth/verification/{id}` with
   * `Authorization: Bearer <secretToken>`, checks `affiliations` (`student`) & `test === false`,
   * maps `entityId` -> `university_id`, and transitions user to `onboarding`.
   */
  async handleCallback(
    query: StudidCallbackQuery,
  ): Promise<CallbackOutcomeWithTarget> {
    const existing = await this.onboardingRepo.findStudidVerificationById(
      query.verificationId,
    );
    if (existing === null) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Unknown verification session.',
      );
    }

    const incomingStateHash = this.secretCrypto.hashCallbackState(query.state);
    const stateValid =
      incomingStateHash.byteLength === existing.callback_state_hash.byteLength &&
      timingSafeEqual(incomingStateHash, existing.callback_state_hash);

    if (!stateValid) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Verification callback state mismatch.',
      );
    }

    if (existing.status !== 'pending') {
      throw new AppHttpException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'This verification session has already been processed.',
      );
    }

    const reconciled = await this.reconcilePendingSession(existing, true);
    return {
      payload: reconciled,
      targetPlatform: existing.target_platform,
    };
  }

  /**
   * Step 4–6 (Authenticated Status & Polling): Enforces strict session ownership
   * (`row.user_id === userId`), reconciles pending Studid session if ready, and
   * returns current verification state + `authState` for onboarding transition.
   */
  async getStatus(
    userId: string,
    verificationId?: string,
  ): Promise<StudidStatusResponse> {
    let user = await this.authRepo.findUserById(userId);
    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    let sessionRow: StudidVerificationRow | null = null;
    if (verificationId !== undefined) {
      sessionRow =
        await this.onboardingRepo.findStudidVerificationById(verificationId);
      if (sessionRow === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'Verification session not found.',
        );
      }
      if (sessionRow.user_id !== userId) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You do not own this verification session.',
        );
      }
    } else {
      sessionRow =
        await this.onboardingRepo.findLatestStudidVerificationForUser(userId);
    }

    if (sessionRow !== null && sessionRow.status === 'pending') {
      const nowMs = Date.now();
      const lastPoll =
        this.lastPollByVerification.get(sessionRow.verification_id) ?? 0;
      if (nowMs - lastPoll >= MIN_POLL_INTERVAL_MS) {
        this.lastPollByVerification.set(sessionRow.verification_id, nowMs);
        await this.reconcilePendingSession(sessionRow, false);
        sessionRow = await this.onboardingRepo.findStudidVerificationById(
          sessionRow.verification_id,
        );
        const refreshedUser = await this.authRepo.findUserById(userId);
        if (refreshedUser !== null) {
          user = refreshedUser;
        }
      }
    }

    return this.buildStatusResponse(user, sessionRow);
  }

  private async buildStatusResponse(
    user: CoreUserRow,
    sessionRow: StudidVerificationRow | null,
  ): Promise<StudidStatusResponse> {
    const resolvedUniId = user.university_id ?? sessionRow?.university_id ?? null;
    const entityRecord =
      resolvedUniId !== null
        ? await this.onboardingRepo.findUniversityEntityById(resolvedUniId)
        : null;
    const catalogUni =
      resolvedUniId !== null
        ? UNIVERSITY_CATALOG.find((u) => u.id === resolvedUniId) ?? null
        : null;

    const universityName =
      entityRecord?.display_name ?? catalogUni?.name ?? null;
    const city = entityRecord?.city ?? catalogUni?.city ?? null;
    const entityId = entityRecord?.entity_id ?? sessionRow?.entity_id ?? null;

    const verificationStatus = user.is_student_verified
      ? ('verified' as const)
      : (sessionRow?.status ?? ('idle' as const));

    const profile = await this.authRepo.findProfileByUserId(user.id);
    const baseAuthState = buildAuthState(user, profile);
    const enrichedAuthState =
      baseAuthState.status === 'onboarding'
        ? {
            status: 'onboarding' as const,
            user: {
              ...baseAuthState.user,
              homeUniversityName:
                baseAuthState.user.homeUniversityName ?? universityName,
              homeCityName: baseAuthState.user.homeCityName ?? city,
            },
          }
        : baseAuthState;

    return StudidStatusResponseSchema.parse({
      verificationId: sessionRow?.verification_id ?? null,
      verificationStatus,
      is_student_verified: user.is_student_verified,
      university_id: user.university_id,
      university_name: universityName,
      city,
      entity_id: entityId,
      verified_at: user.verified_at ? user.verified_at.toISOString() : null,
      provider: 'studid',
      attribution: STUDID_ATTRIBUTION,
      resendCooldownSeconds: this.computeCooldownSeconds(user.id, Date.now()),
      authState: enrichedAuthState,
    });
  }

  private async reconcilePendingSession(
    snapshotRow: StudidVerificationRow,
    fromCallback: boolean,
  ): Promise<StudidCallbackResponse> {
    const nowMs = Date.now();
    const userBefore = await this.authRepo.findUserById(snapshotRow.user_id);
    if (userBefore === null || userBefore.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account is no longer active.',
      );
    }

    const effectiveRole = userBefore.role ?? 'incoming';
    const elapsedMs = Math.max(0, nowMs - snapshotRow.created_at.getTime());

    // Check 60-minute expiration window before calling upstream
    if (
      nowMs > snapshotRow.expires_at.getTime() ||
      snapshotRow.secret_token_encrypted === null
    ) {
      await this.onboardingRepo.withTransaction(async (tx) => {
        const locked =
          await this.onboardingRepo.findStudidVerificationByIdForUpdate(
            snapshotRow.verification_id,
            tx,
          );
        if (locked !== null && locked.status === 'pending') {
          await this.onboardingRepo.completeStudidVerification(
            {
              verificationId: locked.verification_id,
              status: 'expired',
              entityId: null,
              universityId: null,
              subjectDigest: null,
            },
            tx,
          );
          await this.onboardingRepo.recordVerificationMetric(
            {
              role: effectiveRole,
              outcome: 'expired',
              universityId: null,
              durationMs: elapsedMs,
            },
            tx,
          );
        }
      });

      return StudidCallbackResponseSchema.parse({
        verificationId: snapshotRow.verification_id,
        verificationStatus: 'expired',
        is_student_verified: false,
        university_id: null,
        university_name: null,
        entity_id: null,
        verified_at: null,
        provider: 'studid',
        attribution: STUDID_ATTRIBUTION,
        message: 'Verification session expired. Start a new Studid verification.',
      });
    }

    const secretToken = this.secretCrypto.decryptSecretToken(
      snapshotRow.secret_token_encrypted,
      snapshotRow.verification_id,
    );

    const upstreamResult = await this.studidClient.getVerificationStatus(
      snapshotRow.verification_id,
      secretToken,
    );

    if (upstreamResult === 'not_found_or_expired') {
      await this.onboardingRepo.withTransaction(async (tx) => {
        const locked =
          await this.onboardingRepo.findStudidVerificationByIdForUpdate(
            snapshotRow.verification_id,
            tx,
          );
        if (locked !== null && locked.status === 'pending') {
          await this.onboardingRepo.completeStudidVerification(
            {
              verificationId: locked.verification_id,
              status: 'expired',
              entityId: null,
              universityId: null,
              subjectDigest: null,
            },
            tx,
          );
          await this.onboardingRepo.recordVerificationMetric(
            {
              role: effectiveRole,
              outcome: 'expired',
              universityId: null,
              durationMs: elapsedMs,
            },
            tx,
          );
        }
      });

      return StudidCallbackResponseSchema.parse({
        verificationId: snapshotRow.verification_id,
        verificationStatus: 'expired',
        is_student_verified: false,
        university_id: null,
        university_name: null,
        entity_id: null,
        verified_at: null,
        provider: 'studid',
        attribution: STUDID_ATTRIBUTION,
        message: 'Studid verification session expired.',
      });
    }

    // `session` is null until the student finishes university SSO
    if (upstreamResult.session === null) {
      return StudidCallbackResponseSchema.parse({
        verificationId: snapshotRow.verification_id,
        verificationStatus: 'pending',
        is_student_verified: false,
        university_id: null,
        university_name: null,
        entity_id: null,
        verified_at: null,
        provider: 'studid',
        attribution: STUDID_ATTRIBUTION,
        message: fromCallback
          ? 'University sign-in was not completed yet.'
          : 'Waiting for university SSO sign-in to complete.',
      });
    }

    const studidSession = upstreamResult.session;
    const entityId = studidSession.entityId.trim();

    // Reject test-mode sessions (`test === true` carries no academic verification)
    if (studidSession.test !== false) {
      await this.onboardingRepo.withTransaction(async (tx) => {
        const locked =
          await this.onboardingRepo.findStudidVerificationByIdForUpdate(
            snapshotRow.verification_id,
            tx,
          );
        if (locked !== null && locked.status === 'pending') {
          await this.onboardingRepo.completeStudidVerification(
            {
              verificationId: locked.verification_id,
              status: 'rejected_test_session',
              entityId,
              universityId: null,
              subjectDigest: null,
            },
            tx,
          );
          await this.onboardingRepo.recordVerificationMetric(
            {
              role: effectiveRole,
              outcome: 'failed',
              universityId: null,
              durationMs: elapsedMs,
            },
            tx,
          );
        }
      });

      return StudidCallbackResponseSchema.parse({
        verificationId: snapshotRow.verification_id,
        verificationStatus: 'rejected_test_session',
        is_student_verified: false,
        university_id: null,
        university_name: null,
        entity_id: entityId,
        verified_at: null,
        provider: 'studid',
        attribution: STUDID_ATTRIBUTION,
        message:
          'Test identity provider logins cannot verify live student accounts.',
      });
    }

    // Fetch institution display name metadata from Studid `/v2/entities/{id}`
    const upstreamEntityMeta =
      await this.studidClient.fetchEntityMetadata(entityId);
    const resolvedMeta = resolveInstitutionMetadata(
      entityId,
      upstreamEntityMeta.displayName,
      upstreamEntityMeta.countryCode,
    );

    // Strictly enforce `student` affiliation (`affiliations` must contain `student`)
    if (!hasQualifyingStudentAffiliation(studidSession)) {
      await this.onboardingRepo.withTransaction(async (tx) => {
        const locked =
          await this.onboardingRepo.findStudidVerificationByIdForUpdate(
            snapshotRow.verification_id,
            tx,
          );
        if (locked !== null && locked.status === 'pending') {
          const entityRow = await this.onboardingRepo.upsertUniversityEntity(
            {
              candidateUniversityId: resolvedMeta.candidateUniversityId,
              entityId,
              displayName: resolvedMeta.displayName,
              countryCode: resolvedMeta.countryCode,
              city: resolvedMeta.city,
            },
            tx,
          );
          await this.onboardingRepo.completeStudidVerification(
            {
              verificationId: locked.verification_id,
              status: 'rejected_not_student',
              entityId,
              universityId: entityRow.university_id,
              subjectDigest: null,
            },
            tx,
          );
          await this.onboardingRepo.recordVerificationMetric(
            {
              role: effectiveRole,
              outcome: 'inconclusive',
              universityId: entityRow.university_id,
              durationMs: elapsedMs,
            },
            tx,
          );
        }
      });

      return StudidCallbackResponseSchema.parse({
        verificationId: snapshotRow.verification_id,
        verificationStatus: 'rejected_not_student',
        is_student_verified: false,
        university_id: null,
        university_name: resolvedMeta.displayName,
        entity_id: entityId,
        verified_at: null,
        provider: 'studid',
        attribution: STUDID_ATTRIBUTION,
        message:
          'Your university did not assert an active `student` affiliation attribute.',
      });
    }

    const subjectDigest =
      !this.config.STUDID_ALLOW_MULTI_ACCOUNT &&
      studidSession.authIdentifier !== null &&
      studidSession.authIdentifier.trim().length > 0
        ? this.secretCrypto.hashInstitutionSubject(
            entityId,
            studidSession.authIdentifier,
          )
        : null;

    // Finalize verification inside a strict database transaction
    const outcome = await this.onboardingRepo.withTransaction(async (tx) => {
      const locked =
        await this.onboardingRepo.findStudidVerificationByIdForUpdate(
          snapshotRow.verification_id,
          tx,
        );
      if (locked === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'Verification session not found.',
        );
      }

      const entityRow = await this.onboardingRepo.upsertUniversityEntity(
        {
          candidateUniversityId: resolvedMeta.candidateUniversityId,
          entityId,
          displayName: resolvedMeta.displayName,
          countryCode: resolvedMeta.countryCode,
          city: resolvedMeta.city,
        },
        tx,
      );

      if (locked.status !== 'pending') {
        const latestUser = await this.authRepo.findUserById(locked.user_id, tx);
        return {
          kind: 'already_processed' as const,
          status: locked.status,
          entityRow,
          verifiedAt: latestUser?.verified_at ?? null,
          isVerified: latestUser?.is_student_verified ?? false,
        };
      }

      if (subjectDigest !== null && !this.config.STUDID_ALLOW_MULTI_ACCOUNT) {
        const duplicateClaim =
          await this.onboardingRepo.isSubjectClaimedByAnotherUser(
            entityId,
            subjectDigest,
            locked.user_id,
            tx,
          );
        if (duplicateClaim) {
          await this.onboardingRepo.completeStudidVerification(
            {
              verificationId: locked.verification_id,
              status: 'rejected_duplicate_subject',
              entityId,
              universityId: entityRow.university_id,
              subjectDigest: null,
            },
            tx,
          );
          await this.onboardingRepo.recordVerificationMetric(
            {
              role: effectiveRole,
              outcome: 'failed',
              universityId: entityRow.university_id,
              durationMs: elapsedMs,
            },
            tx,
          );
          return {
            kind: 'duplicate_subject' as const,
            entityRow,
          };
        }
      }

      const updatedUser = await this.onboardingRepo.markStudentVerified(
        locked.user_id,
        entityRow.university_id,
        entityRow.display_name,
        tx,
      );
      if (updatedUser === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'User account not found.',
        );
      }

      await this.onboardingRepo.completeStudidVerification(
        {
          verificationId: locked.verification_id,
          status: 'verified',
          entityId,
          universityId: entityRow.university_id,
          subjectDigest,
        },
        tx,
      );

      await this.onboardingRepo.recordVerificationMetric(
        {
          role: updatedUser.role ?? effectiveRole,
          outcome: 'verified',
          universityId: entityRow.university_id,
          durationMs: elapsedMs,
        },
        tx,
      );

      return {
        kind: 'verified' as const,
        entityRow,
        verifiedAt: updatedUser.verified_at ?? new Date(),
      };
    });

    if (outcome.kind === 'duplicate_subject') {
      return StudidCallbackResponseSchema.parse({
        verificationId: snapshotRow.verification_id,
        verificationStatus: 'rejected_duplicate_subject',
        is_student_verified: false,
        university_id: null,
        university_name: outcome.entityRow.display_name,
        entity_id: entityId,
        verified_at: null,
        provider: 'studid',
        attribution: STUDID_ATTRIBUTION,
        message:
          'This university student identity is already linked to another account.',
      });
    }

    if (outcome.kind === 'already_processed') {
      return StudidCallbackResponseSchema.parse({
        verificationId: snapshotRow.verification_id,
        verificationStatus: outcome.status,
        is_student_verified: outcome.isVerified,
        university_id: outcome.isVerified
          ? outcome.entityRow.university_id
          : null,
        university_name: outcome.entityRow.display_name,
        entity_id: entityId,
        verified_at: outcome.verifiedAt
          ? outcome.verifiedAt.toISOString()
          : null,
        provider: 'studid',
        attribution: STUDID_ATTRIBUTION,
        message: outcome.isVerified
          ? 'Student status verified via Studid.'
          : 'Verification session already finalized.',
      });
    }

    return StudidCallbackResponseSchema.parse({
      verificationId: snapshotRow.verification_id,
      verificationStatus: 'verified',
      is_student_verified: true,
      university_id: outcome.entityRow.university_id,
      university_name: outcome.entityRow.display_name,
      entity_id: entityId,
      verified_at: outcome.verifiedAt.toISOString(),
      provider: 'studid',
      attribution: STUDID_ATTRIBUTION,
      message: 'Student status verified via Studid.',
    });
  }
}
