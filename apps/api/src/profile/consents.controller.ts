import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  UpdateConsentsRequestSchema,
  type ConsentsResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../auth/jwt-auth.guard.js';
import { AppHttpException } from '../common/app-error.js';
import { ProfileService } from './profile.service.js';

@Controller('consents')
@UseGuards(JwtAuthGuard)
export class ConsentsController {
  constructor(
    @Inject(ProfileService)
    private readonly profileService: ProfileService,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async getConsents(@Req() req: Request): Promise<ConsentsResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    return this.profileService.getConsents(principal.userId);
  }

  @Patch()
  @HttpCode(HttpStatus.OK)
  async updateConsents(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<ConsentsResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const validated = UpdateConsentsRequestSchema.parse(body);
    return this.profileService.updateConsents(principal.userId, validated);
  }
}
