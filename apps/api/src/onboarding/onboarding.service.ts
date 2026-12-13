import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import {
  LaConfirmResponseSchema,
  LaExtractResponseSchema,
  UNIVERSITY_CATALOG,
  UpdateRoleResponseSchema,
  type LaConfirmRequest,
  type LaConfirmResponse,
  type LaExtractResponse,
  type UpdateRoleRequest,
  type UpdateRoleResponse,
} from '@erasmus/shared';
import { buildAuthState } from '../auth/auth.service.js';
import { AppHttpException } from '../common/app-error.js';
import { AuthRepository } from '../db/repositories/auth.repository.js';
import { OnboardingRepository } from '../db/repositories/onboarding.repository.js';
import { LaPdfParserService } from './la-pdf-parser.js';
import { RuntimeSettingsService } from './runtime-settings.service.js';

@Injectable()
export class OnboardingService {
  constructor(
    @Inject(AuthRepository)
    private readonly authRepo: AuthRepository,
    @Inject(OnboardingRepository)
    private readonly onboardingRepo: OnboardingRepository,
    @Inject(LaPdfParserService)
    private readonly laPdfParser: LaPdfParserService,
    @Optional()
    @Inject(RuntimeSettingsService)
    private readonly runtimeSettings?: RuntimeSettingsService,
  ) {}

  async updateRole(
    userId: string,
    input: UpdateRoleRequest,
  ): Promise<UpdateRoleResponse> {
    const updated = await this.onboardingRepo.updateUserRole(
      userId,
      input.role,
    );
    if (updated === null || updated.role === null) {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Account not found.',
      );
    }

    return UpdateRoleResponseSchema.parse({
      userId: updated.id,
      role: updated.role,
    });
  }

  async extractLearningAgreementPdf(
    pdfBuffer: Buffer,
    mimeType: string,
  ): Promise<LaExtractResponse> {
    const matchesMasterHash =
      this.runtimeSettings?.matchesMasterTestPdf(pdfBuffer) ?? false;
    const hasMasterMarker =
      this.runtimeSettings?.hasMasterTestMarker(pdfBuffer) ?? false;

    if (matchesMasterHash || hasMasterMarker) {
      try {
        if (
          matchesMasterHash &&
          this.runtimeSettings?.isMasterTestLaEnabled() === true
        ) {
          return LaExtractResponseSchema.parse({
            parsedSuccessfully: true,
            pdfDestroyed: true,
            candidates: [],
            fallbackReason: null,
            isMasterTestBypass: true,
            allowAnyCityAndUniversity: true,
          });
        }

        throw new AppHttpException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'This test Learning Agreement PDF is not accepted right now. Please upload your official Learning Agreement PDF.',
        );
      } finally {
        pdfBuffer.fill(0);
      }
    }

    return this.laPdfParser.parseAndDestroy(pdfBuffer, mimeType);
  }

  async confirmLearningAgreement(
    userId: string,
    input: LaConfirmRequest,
  ): Promise<LaConfirmResponse> {
    const user = await this.authRepo.findUserById(userId);
    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account not found.',
      );
    }

    if (!user.is_student_verified) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Complete Studid student verification before setting Learning Agreement details.',
      );
    }

    const isDefer = input.action === 'defer';
    if (isDefer && user.role === 'incoming') {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Incoming students must upload and confirm a Learning Agreement PDF before continuing.',
      );
    }
    const matchedCatalog =
      !isDefer && input.hostUniversityId
        ? UNIVERSITY_CATALOG.find((u) => u.id === input.hostUniversityId) ??
          null
        : !isDefer && input.hostUniversityName
          ? UNIVERSITY_CATALOG.find(
              (u) =>
                u.name.toLowerCase() ===
                input.hostUniversityName?.trim().toLowerCase(),
            ) ?? null
          : null;

    const hostUniversityId = isDefer
      ? null
      : (input.hostUniversityId ?? matchedCatalog?.id ?? null);
    const hostUniversityName = isDefer
      ? null
      : (input.hostUniversityName?.trim() ?? matchedCatalog?.name ?? null);
    const hostCity = isDefer
      ? null
      : (input.hostCity?.trim() ?? matchedCatalog?.city ?? null);
    const status = isDefer ? 'deferred' : 'confirmed';

    await this.onboardingRepo.updateLearningAgreement(
      userId,
      status,
      hostUniversityId,
      hostUniversityName,
      hostCity,
    );

    const profile = await this.authRepo.findProfileByUserId(userId);
    const baseAuthState = buildAuthState(user, profile);
    const homeCatalog =
      user.university_id !== null
        ? UNIVERSITY_CATALOG.find((u) => u.id === user.university_id) ?? null
        : null;

    const updatedAuthState =
      baseAuthState.status === 'onboarding'
        ? {
            status: 'onboarding' as const,
            user: {
              ...baseAuthState.user,
              homeUniversityName:
                baseAuthState.user.homeUniversityName ??
                homeCatalog?.name ??
                null,
              homeCityName:
                baseAuthState.user.homeCityName ?? homeCatalog?.city ?? null,
              hostUniversityId,
              hostUniversityName,
              hostCityName: hostCity,
              learningAgreementDeferred: isDefer,
              nextOnboardingStep: 'profile_setup' as const,
            },
          }
        : baseAuthState;

    return LaConfirmResponseSchema.parse({
      learningAgreementStatus: status,
      hostUniversityId,
      hostUniversityName,
      hostCity,
      authState: updatedAuthState,
    });
  }
}
