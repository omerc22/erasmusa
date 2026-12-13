import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Put,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { memoryStorage } from 'multer';
import {
  ProfileOnboardingRequestSchema,
  ProfileUpdateRequestSchema,
  type AvatarUploadResponse,
  type ProfileOnboardingResponse,
  type ProfileSettingsResponse,
  type ProfileStatsResponse,
  type ProfileUpdateResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../auth/jwt-auth.guard.js';
import { AppHttpException } from '../common/app-error.js';
import { RatingsService } from '../modules/ratings/ratings.service.js';
import { MAX_AVATAR_BYTES } from './avatar-sanitizer.js';
import { ProfileService } from './profile.service.js';

@Controller('profile')
@UseGuards(JwtAuthGuard)
export class ProfileController {
  constructor(
    @Inject(ProfileService)
    private readonly profileService: ProfileService,
    @Inject(RatingsService)
    private readonly ratingsService: RatingsService,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async getProfile(@Req() req: Request): Promise<ProfileSettingsResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    return this.profileService.getProfileSettings(principal.userId);
  }

  @Patch()
  @HttpCode(HttpStatus.OK)
  async updateProfile(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<ProfileUpdateResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const validated = ProfileUpdateRequestSchema.parse(body);
    return this.profileService.updateProfile(principal.userId, validated);
  }

  @Get('stats')
  @HttpCode(HttpStatus.OK)
  async getStats(@Req() req: Request): Promise<ProfileStatsResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    return this.ratingsService.getProfileStats(principal.userId);
  }

  @Put('onboarding')
  @HttpCode(HttpStatus.OK)
  async completeOnboarding(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<ProfileOnboardingResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const validated = ProfileOnboardingRequestSchema.parse(body);
    return this.profileService.completeOnboarding(principal.userId, validated);
  }

  @Post('avatar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_AVATAR_BYTES,
        files: 1,
      },
    }),
  )
  async uploadAvatar(
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<AvatarUploadResponse> {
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
        'Attach a profile photo under the `file` field.',
        { file: ['Profile photo file is required.'] },
      );
    }

    return this.profileService.uploadAvatar(
      principal.userId,
      file.buffer,
      file.mimetype,
    );
  }
}
