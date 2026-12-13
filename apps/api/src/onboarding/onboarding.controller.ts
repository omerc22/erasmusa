import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { memoryStorage } from 'multer';
import {
  LaConfirmRequestSchema,
  MAX_LEARNING_AGREEMENT_BYTES,
  UpdateRoleRequestSchema,
  type LaConfirmResponse,
  type LaExtractResponse,
  type UpdateRoleResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../auth/jwt-auth.guard.js';
import { AppHttpException } from '../common/app-error.js';
import { OnboardingService } from './onboarding.service.js';

@Controller('onboarding')
@UseGuards(JwtAuthGuard)
export class OnboardingController {
  constructor(
    @Inject(OnboardingService)
    private readonly onboardingService: OnboardingService,
  ) {}

  @Patch('role')
  @HttpCode(HttpStatus.OK)
  async updateRole(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<UpdateRoleResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    const validated = UpdateRoleRequestSchema.parse(body);
    return this.onboardingService.updateRole(principal.userId, validated);
  }

  /**
   * Accepts a Learning Agreement PDF strictly in memory (max 10 MB),
   * extracts candidate Receiving/Host Institutions, and IMMEDIATELY wipes
   * the PDF buffer before returning.
   */
  @Post('learning-agreement')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_LEARNING_AGREEMENT_BYTES,
        files: 1,
      },
    }),
  )
  async uploadLearningAgreement(
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<LaExtractResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    if (file === undefined) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Attach a PDF file under the `file` field.',
        { file: ['A Learning Agreement PDF file is required.'] },
      );
    }

    return this.onboardingService.extractLearningAgreementPdf(
      file.buffer,
      file.mimetype,
    );
  }

  @Post('learning-agreement/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmLearningAgreement(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<LaConfirmResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    const validated = LaConfirmRequestSchema.parse(body);
    return this.onboardingService.confirmLearningAgreement(
      principal.userId,
      validated,
    );
  }
}
