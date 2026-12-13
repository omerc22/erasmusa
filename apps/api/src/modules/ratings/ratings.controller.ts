import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  CreateBuddyRatingRequestSchema,
  type CreateBuddyRatingResponse,
  type MatchHistoryResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../../auth/jwt-auth.guard.js';
import { AppHttpException } from '../../common/app-error.js';
import { RatingsService } from './ratings.service.js';

@Controller('ratings')
@UseGuards(JwtAuthGuard)
export class RatingsController {
  constructor(
    @Inject(RatingsService)
    private readonly ratingsService: RatingsService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async submitRating(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<CreateBuddyRatingResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsed = CreateBuddyRatingRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid buddy rating payload.',
      );
    }

    return this.ratingsService.submitRating(principal.userId, parsed.data);
  }
}

@Controller('matches')
@UseGuards(JwtAuthGuard)
export class MatchHistoryController {
  constructor(
    @Inject(RatingsService)
    private readonly ratingsService: RatingsService,
  ) {}

  @Get('history')
  @HttpCode(HttpStatus.OK)
  async getMatchHistory(@Req() req: Request): Promise<MatchHistoryResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    return this.ratingsService.getMatchHistory(principal.userId);
  }
}
