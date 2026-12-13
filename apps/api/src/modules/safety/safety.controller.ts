import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  CreateSafetyReportRequestSchema,
  TriggerSosRequestSchema,
  UnmatchBlockRequestSchema,
  type CreateSafetyReportResponse,
  type TriggerSosResponse,
  type UnmatchBlockResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../../auth/jwt-auth.guard.js';
import { AppHttpException } from '../../common/app-error.js';
import { SafetyService } from './safety.service.js';

@Controller('safety')
@UseGuards(JwtAuthGuard)
export class SafetyController {
  constructor(
    @Inject(SafetyService)
    private readonly safetyService: SafetyService,
  ) {}

  @Post('report')
  @HttpCode(HttpStatus.CREATED)
  async submitReport(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<CreateSafetyReportResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsed = CreateSafetyReportRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid safety report payload.',
      );
    }

    return this.safetyService.submitReport(principal.userId, parsed.data);
  }

  @Post('unmatch-block')
  @HttpCode(HttpStatus.OK)
  async unmatchAndBlock(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<UnmatchBlockResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsed = UnmatchBlockRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid unmatch and block payload.',
      );
    }

    return this.safetyService.unmatchAndBlock(principal.userId, parsed.data);
  }

  @Post('sos')
  @HttpCode(HttpStatus.CREATED)
  async triggerSos(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<TriggerSosResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsed = TriggerSosRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid SOS alert payload.',
      );
    }

    return this.safetyService.triggerSos(principal.userId, parsed.data);
  }
}
