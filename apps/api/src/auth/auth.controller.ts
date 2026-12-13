import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  LogoutRequestSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
  type DeleteAccountResponse,
  type ForgotPasswordResponse,
  type LoginResponse,
  type LogoutResponse,
  type RefreshResponse,
  type RegisterResponse,
  type ResetPasswordResponse,
} from '@erasmus/shared';
import { AppHttpException } from '../common/app-error.js';
import { AuthService } from './auth.service.js';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from './jwt-auth.guard.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService)
    private readonly authService: AuthService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() body: unknown): Promise<RegisterResponse> {
    const validated = RegisterRequestSchema.parse(body);
    return this.authService.register(validated);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() body: unknown): Promise<LoginResponse> {
    const validated = LoginRequestSchema.parse(body);
    return this.authService.login(validated);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() body: unknown): Promise<RefreshResponse> {
    const validated = RefreshRequestSchema.parse(body);
    return this.authService.refresh(validated);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Body() body: unknown): Promise<LogoutResponse> {
    const validated = LogoutRequestSchema.parse(body);
    return this.authService.logout(validated);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() body: unknown): Promise<ForgotPasswordResponse> {
    const validated = ForgotPasswordRequestSchema.parse(body);
    return this.authService.forgotPassword(validated);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() body: unknown): Promise<ResetPasswordResponse> {
    const validated = ResetPasswordRequestSchema.parse(body);
    return this.authService.resetPassword(validated);
  }

  @Delete('account')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async deleteAccount(@Req() req: Request): Promise<DeleteAccountResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    return this.authService.deleteAccount(principal.userId);
  }
}
