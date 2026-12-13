import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  CreateMatchRequestBodySchema,
  MatchDecisionRequestSchema,
  MatchRespondRequestSchema,
  UuidSchema,
  type CancelMatchRequestResponse,
  type CreateMatchRequestResponse,
  type MatchDecisionResponse,
  type MatchOverviewResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../../auth/jwt-auth.guard.js';
import { AppHttpException } from '../../common/app-error.js';
import { MatchingService } from './matching.service.js';

@Controller('matches')
@UseGuards(JwtAuthGuard)
export class MatchingController {
  constructor(
    @Inject(MatchingService)
    private readonly matchingService: MatchingService,
  ) {}

  @Get('current')
  @HttpCode(HttpStatus.OK)
  async getCurrent(@Req() req: Request): Promise<MatchOverviewResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    return this.matchingService.getOverview(principal.userId);
  }

  @Post('request')
  @HttpCode(HttpStatus.OK)
  async requestMatch(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<CreateMatchRequestResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    const validated = CreateMatchRequestBodySchema.parse(body ?? {});
    return this.matchingService.requestMatch(principal.userId, validated);
  }

  @Post('request/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelRequest(
    @Req() req: Request,
  ): Promise<CancelMatchRequestResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    return this.matchingService.cancelActiveRequest(principal.userId);
  }

  @Post(':matchId/decision')
  @HttpCode(HttpStatus.OK)
  async decide(
    @Req() req: Request,
    @Param('matchId') rawMatchId: string,
    @Body() body: unknown,
  ): Promise<MatchDecisionResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsedId = UuidSchema.safeParse(rawMatchId);
    if (!parsedId.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid matchId parameter.',
      );
    }

    const validatedBody = MatchDecisionRequestSchema.parse(body);
    return this.matchingService.decideOnMatch(
      principal.userId,
      parsedId.data,
      validatedBody,
    );
  }

  @Post(':matchId/respond')
  @HttpCode(HttpStatus.OK)
  async respond(
    @Req() req: Request,
    @Param('matchId') rawMatchId: string,
    @Body() body: unknown,
  ): Promise<MatchDecisionResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsedId = UuidSchema.safeParse(rawMatchId);
    if (!parsedId.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid matchId parameter.',
      );
    }

    const validatedBody = MatchRespondRequestSchema.parse(body);
    return this.matchingService.decideOnMatch(
      principal.userId,
      parsedId.data,
      { decision: validatedBody.action },
    );
  }
}
