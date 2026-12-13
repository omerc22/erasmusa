import type { z } from 'zod';
import {
  ApiErrorSchema,
  CancelMatchRequestResponseSchema,
  CityPhotoResponseSchema,
  ConsentsResponseSchema,
  CreateBuddyRatingRequestSchema,
  CreateBuddyRatingResponseSchema,
  CreateMatchRequestBodySchema,
  CreateMatchRequestResponseSchema,
  CreateSafetyReportRequestSchema,
  CreateSafetyReportResponseSchema,
  DeleteAccountResponseSchema,
  ForgotPasswordRequestSchema,
  ForgotPasswordResponseSchema,
  LaConfirmRequestSchema,
  LaConfirmResponseSchema,
  LaExtractResponseSchema,
  LoginRequestSchema,
  LoginResponseSchema,
  LogoutRequestSchema,
  LogoutResponseSchema,
  MatchDecisionRequestSchema,
  MatchDecisionResponseSchema,
  MatchHistoryResponseSchema,
  MatchesListResponseSchema,
  MatchOverviewResponseSchema,
  MatchRespondRequestSchema,
  PaginatedMessagesResponseSchema,
  ProfileOnboardingRequestSchema,
  ProfileOnboardingResponseSchema,
  ProfileSettingsResponseSchema,
  ProfileStatsResponseSchema,
  ProfileUpdateRequestSchema,
  ProfileUpdateResponseSchema,
  RefreshRequestSchema,
  RefreshResponseSchema,
  RegisterPushTokenRequestSchema,
  RegisterPushTokenResponseSchema,
  RegisterRequestSchema,
  RegisterResponseSchema,
  ResetPasswordRequestSchema,
  ResetPasswordResponseSchema,
  SendMessageRequestSchema,
  SendMessageResponseSchema,
  StudidStartRequestSchema,
  StudidStartResponseSchema,
  StudidStatusResponseSchema,
  TriggerSosRequestSchema,
  TriggerSosResponseSchema,
  UniversitySearchResponseSchema,
  UnmatchBlockRequestSchema,
  UnmatchBlockResponseSchema,
  UpdateConsentsRequestSchema,
  UpdateRoleRequestSchema,
  UpdateRoleResponseSchema,
  AvatarUploadResponseSchema,
  type ApiErrorCode,
  type AvatarUploadResponse,
  type CancelMatchRequestResponse,
  type CityPhotoResponse,
  type ConsentsResponse,
  type CreateBuddyRatingInput,
  type CreateBuddyRatingResponse,
  type CreateMatchRequestBody,
  type CreateMatchRequestResponse,
  type CreateSafetyReportInput,
  type CreateSafetyReportResponse,
  type DeleteAccountResponse,
  type FieldErrors,
  type ForgotPasswordRequest,
  type ForgotPasswordResponse,
  type LaConfirmRequest,
  type LaConfirmResponse,
  type LaExtractResponse,
  type LoginRequest,
  type LoginResponse,
  type LogoutResponse,
  type MatchDecisionRequest,
  type MatchDecisionResponse,
  type MatchHistoryResponse,
  type MatchesListResponse,
  type MatchOverviewResponse,
  type MatchRespondRequest,
  type PaginatedMessagesResponse,
  type ProfileOnboardingRequest,
  type ProfileOnboardingResponse,
  type ProfileSettingsResponse,
  type ProfileStatsResponse,
  type ProfileUpdateInput,
  type ProfileUpdateResponse,
  type RefreshResponse,
  type RegisterPushTokenRequest,
  type RegisterPushTokenResponse,
  type RegisterRequest,
  type RegisterResponse,
  type ResetPasswordRequest,
  type ResetPasswordResponse,
  type SendMessageRequest,
  type SendMessageResponse,
  type StudidStartRequestInput,
  type StudidStartResponse,
  type StudidStatusResponse,
  type TriggerSosInput,
  type TriggerSosResponse,
  type UniversitySearchResponse,
  type UnmatchBlockInput,
  type UnmatchBlockResponse,
  type UpdateConsentsInput,
  type UpdateRoleRequest,
  type UpdateRoleResponse,
} from '@erasmus/shared';
import type { SecureTokenStorage } from './secureStorage';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly fieldErrors: FieldErrors | undefined;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    fieldErrors?: FieldErrors,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export interface ApiRequestOptions<TSchema extends z.ZodType> {
  readonly path: string;
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  readonly responseSchema: TSchema;
  readonly requiresAuth?: boolean;
  readonly signal?: AbortSignal;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface ApiClientConfig {
  readonly baseUrl: string;
  readonly storage: SecureTokenStorage;
  readonly fetchFn: FetchLike;
  readonly onSessionExpired?: () => void;
}

function normalizeBaseUrl(raw: string): string {
  return raw.replace(/\/+$/, '');
}

async function readJsonSafely(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.trim().length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return null;
  }
}

function buildApiError(status: number, rawBody: unknown): ApiClientError {
  const parsed = ApiErrorSchema.safeParse(rawBody);
  if (parsed.success) {
    return new ApiClientError(
      status,
      parsed.data.code,
      parsed.data.message,
      parsed.data.fieldErrors,
    );
  }

  const fallbackCode: ApiErrorCode =
    status === 401
      ? 'UNAUTHORIZED'
      : status === 403
        ? 'FORBIDDEN'
        : status === 404
          ? 'NOT_FOUND'
          : status === 409
            ? 'CONFLICT'
            : status === 429
              ? 'RATE_LIMITED'
              : status >= 400 && status < 500
                ? 'VALIDATION_ERROR'
                : 'INTERNAL_ERROR';

  return new ApiClientError(
    status,
    fallbackCode,
    'Request failed. Please try again.',
  );
}

/**
 * Zod-validated API client with SecureStore token injection and single-flight
 * 401 refresh-token retry queue.
 */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly storage: SecureTokenStorage;
  private readonly fetchFn: FetchLike;
  private onSessionExpiredCallback: (() => void) | undefined;
  private inFlightRefresh: Promise<string | null> | null = null;

  constructor(config: ApiClientConfig) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
    this.storage = config.storage;
    this.fetchFn = config.fetchFn;
    this.onSessionExpiredCallback = config.onSessionExpired;
  }

  setOnSessionExpired(handler: () => void): void {
    this.onSessionExpiredCallback = handler;
  }

  async request<TSchema extends z.ZodType>(
    options: ApiRequestOptions<TSchema>,
  ): Promise<z.infer<TSchema>> {
    return this.executeRequest(options, false);
  }

  private async executeRequest<TSchema extends z.ZodType>(
    options: ApiRequestOptions<TSchema>,
    isRetry: boolean,
  ): Promise<z.infer<TSchema>> {
    const requiresAuth = options.requiresAuth ?? true;
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    const isFormData =
      typeof FormData !== 'undefined' && options.body instanceof FormData;

    if (options.body !== undefined && !isFormData) {
      headers['Content-Type'] = 'application/json';
    }

    if (requiresAuth) {
      const accessToken = await this.storage.getAccessToken();
      if (accessToken !== null) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
    }

    let response: Response;
    try {
      if (isFormData && typeof XMLHttpRequest !== 'undefined') {
        response = await this.sendFormDataWithXhr(
          `${this.baseUrl}${options.path}`,
          options.method,
          headers,
          options.body as FormData,
        );
      } else {
        const requestInit: RequestInit = {
          method: options.method,
          headers,
        };
        if (options.body !== undefined) {
          requestInit.body = isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body);
        }
        if (options.signal !== undefined) {
          requestInit.signal = options.signal;
        }

        response = await this.fetchFn(
          `${this.baseUrl}${options.path}`,
          requestInit,
        );
      }
    } catch {
      throw new ApiClientError(
        0,
        'INTERNAL_ERROR',
        'Network request failed. Check your connection and try again.',
      );
    }

    // Automatic 401 refresh-token retry queue
    if (response.status === 401 && requiresAuth && !isRetry) {
      const freshAccessToken = await this.queueTokenRefresh();
      if (freshAccessToken !== null) {
        return this.executeRequest(options, true);
      }

      await this.handleSessionExpired();
      const rawBody = await readJsonSafely(response);
      throw buildApiError(401, rawBody);
    }

    const rawBody = await readJsonSafely(response);

    if (!response.ok) {
      if (response.status === 401 && requiresAuth) {
        await this.handleSessionExpired();
      }
      throw buildApiError(response.status, rawBody);
    }

    const parsed = options.responseSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new ApiClientError(
        502,
        'INTERNAL_ERROR',
        'Received an unexpected response format from the server.',
      );
    }

    return parsed.data;
  }

  private queueTokenRefresh(): Promise<string | null> {
    if (this.inFlightRefresh !== null) {
      return this.inFlightRefresh;
    }

    this.inFlightRefresh = this.performTokenRefresh().finally(() => {
      this.inFlightRefresh = null;
    });

    return this.inFlightRefresh;
  }

  private async performTokenRefresh(): Promise<string | null> {
    const currentRefreshToken = await this.storage.getRefreshToken();
    if (currentRefreshToken === null) {
      return null;
    }

    const validatedRequest = RefreshRequestSchema.safeParse({
      refreshToken: currentRefreshToken,
    });
    if (!validatedRequest.success) {
      return null;
    }

    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validatedRequest.data),
      });
    } catch {
      return null;
    }

    if (!response.ok) {
      return null;
    }

    const rawBody = await readJsonSafely(response);
    const parsed = RefreshResponseSchema.safeParse(rawBody);
    if (!parsed.success) {
      return null;
    }

    await this.storage.setTokens({
      accessToken: parsed.data.accessToken,
      refreshToken: parsed.data.refreshToken,
    });

    return parsed.data.accessToken;
  }

  private async handleSessionExpired(): Promise<void> {
    await this.storage.clearAll();
    this.onSessionExpiredCallback?.();
  }

  async register(input: RegisterRequest): Promise<RegisterResponse> {
    const validated = RegisterRequestSchema.parse(input);
    const response = await this.request({
      path: '/api/v1/auth/register',
      method: 'POST',
      body: validated,
      responseSchema: RegisterResponseSchema,
      requiresAuth: false,
    });

    await this.storage.setTokens({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    });

    return response;
  }

  async login(input: LoginRequest): Promise<LoginResponse> {
    const validated = LoginRequestSchema.parse(input);
    const response = await this.request({
      path: '/api/v1/auth/login',
      method: 'POST',
      body: validated,
      responseSchema: LoginResponseSchema,
      requiresAuth: false,
    });

    await this.storage.setTokens({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    });

    return response;
  }

  async refresh(refreshToken: string): Promise<RefreshResponse> {
    const validated = RefreshRequestSchema.parse({ refreshToken });
    const response = await this.request({
      path: '/api/v1/auth/refresh',
      method: 'POST',
      body: validated,
      responseSchema: RefreshResponseSchema,
      requiresAuth: false,
    });

    await this.storage.setTokens({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    });

    return response;
  }

  async logout(): Promise<LogoutResponse> {
    const refreshToken = await this.storage.getRefreshToken();
    try {
      if (refreshToken !== null) {
        const validated = LogoutRequestSchema.safeParse({ refreshToken });
        if (validated.success) {
          await this.request({
            path: '/api/v1/auth/logout',
            method: 'POST',
            body: validated.data,
            responseSchema: LogoutResponseSchema,
            requiresAuth: false,
          });
        }
      }
    } finally {
      await this.storage.clearAll();
    }
    return { revoked: true };
  }

  async deleteAccount(): Promise<DeleteAccountResponse> {
    const response = await this.request({
      path: '/api/v1/auth/account',
      method: 'DELETE',
      responseSchema: DeleteAccountResponseSchema,
      requiresAuth: true,
    });
    await this.storage.clearAll();
    return response;
  }

  async updateRole(input: UpdateRoleRequest): Promise<UpdateRoleResponse> {
    const validated = UpdateRoleRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/onboarding/role',
      method: 'PATCH',
      body: validated,
      responseSchema: UpdateRoleResponseSchema,
      requiresAuth: true,
    });
  }

  async getStudidStatus(
    verificationId?: string,
  ): Promise<StudidStatusResponse> {
    const query =
      verificationId !== undefined
        ? `?verificationId=${encodeURIComponent(verificationId)}`
        : '';
    return this.request({
      path: `/api/v1/verification/studid/status${query}`,
      method: 'GET',
      responseSchema: StudidStatusResponseSchema,
      requiresAuth: true,
    });
  }

  async startStudidVerification(
    input: StudidStartRequestInput = {},
  ): Promise<StudidStartResponse> {
    const validated = StudidStartRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/verification/studid/start',
      method: 'POST',
      body: validated,
      responseSchema: StudidStartResponseSchema,
      requiresAuth: true,
    });
  }

  async uploadLearningAgreementPdf(file: {
    readonly uri: string;
    readonly name: string;
    readonly mimeType: string;
  }): Promise<LaExtractResponse> {
    const formData = await this.buildMultipartFileFormData(file);

    return this.request({
      path: '/api/v1/onboarding/learning-agreement',
      method: 'POST',
      body: formData,
      responseSchema: LaExtractResponseSchema,
      requiresAuth: true,
    });
  }

  async confirmLearningAgreement(
    input: LaConfirmRequest,
  ): Promise<LaConfirmResponse> {
    const validated = LaConfirmRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/onboarding/learning-agreement/confirm',
      method: 'POST',
      body: validated,
      responseSchema: LaConfirmResponseSchema,
      requiresAuth: true,
    });
  }

  async searchUniversities(
    query: string,
    limit = 12,
  ): Promise<UniversitySearchResponse> {
    const params = new URLSearchParams({
      q: query,
      limit: String(limit),
    });
    return this.request({
      path: `/api/v1/universities?${params.toString()}`,
      method: 'GET',
      responseSchema: UniversitySearchResponseSchema,
      requiresAuth: false,
    });
  }

  async uploadProfileAvatar(file: {
    readonly uri: string;
    readonly name: string;
    readonly mimeType: string;
  }): Promise<AvatarUploadResponse> {
    const formData = await this.buildMultipartFileFormData(file);

    return this.request({
      path: '/api/v1/profile/avatar',
      method: 'POST',
      body: formData,
      responseSchema: AvatarUploadResponseSchema,
      requiresAuth: true,
    });
  }

  /**
   * Builds a cross-platform `FormData` payload:
   * - On Web (`blob:` / `data:` / `http:` URIs), fetches the real `Blob` so the browser
   *   sends actual binary bytes instead of `"[object Object]"`.
   * - On React Native (iOS / Android `file://` / `content://`), uses `{ uri, name, type }`.
   */
  private async buildMultipartFileFormData(file: {
    readonly uri: string;
    readonly name: string;
    readonly mimeType: string;
  }): Promise<FormData> {
    const formData = new FormData();
    const isWebUri =
      file.uri.startsWith('blob:') ||
      file.uri.startsWith('data:') ||
      file.uri.startsWith('http://') ||
      file.uri.startsWith('https://');

    if (isWebUri) {
      const fetched = await this.fetchFn(file.uri);
      const blob = await fetched.blob();
      formData.append('file', blob, file.name);
      return formData;
    }

    const rnFilePart: Record<string, string> = {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    };
    formData.append('file', rnFilePart as unknown as Blob);
    return formData;
  }

  async completeProfileOnboarding(
    input: ProfileOnboardingRequest,
  ): Promise<ProfileOnboardingResponse> {
    const validated = ProfileOnboardingRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/profile/onboarding',
      method: 'PUT',
      body: validated,
      responseSchema: ProfileOnboardingResponseSchema,
      requiresAuth: true,
    });
  }

  getMatchOverview(): Promise<MatchOverviewResponse> {
    return this.request({
      path: '/api/v1/matches/current',
      method: 'GET',
      responseSchema: MatchOverviewResponseSchema,
      requiresAuth: true,
    });
  }

  requestMatch(input: CreateMatchRequestBody = {}): Promise<CreateMatchRequestResponse> {
    const validated = CreateMatchRequestBodySchema.parse(input);
    return this.request({
      path: '/api/v1/matches/request',
      method: 'POST',
      body: validated,
      responseSchema: CreateMatchRequestResponseSchema,
      requiresAuth: true,
    });
  }

  cancelMatchRequest(): Promise<CancelMatchRequestResponse> {
    return this.request({
      path: '/api/v1/matches/request/cancel',
      method: 'POST',
      responseSchema: CancelMatchRequestResponseSchema,
      requiresAuth: true,
    });
  }

  decideOnMatch(matchId: string, input: MatchDecisionRequest): Promise<MatchDecisionResponse> {
    const validated = MatchDecisionRequestSchema.parse(input);
    return this.request({
      path: `/api/v1/matches/${encodeURIComponent(matchId)}/decision`,
      method: 'POST',
      body: validated,
      responseSchema: MatchDecisionResponseSchema,
      requiresAuth: true,
    });
  }

  forgotPassword(
    input: ForgotPasswordRequest,
  ): Promise<ForgotPasswordResponse> {
    const validated = ForgotPasswordRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/auth/forgot-password',
      method: 'POST',
      body: validated,
      responseSchema: ForgotPasswordResponseSchema,
      requiresAuth: false,
    });
  }

  resetPassword(
    input: ResetPasswordRequest,
  ): Promise<ResetPasswordResponse> {
    const validated = ResetPasswordRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/auth/reset-password',
      method: 'POST',
      body: validated,
      responseSchema: ResetPasswordResponseSchema,
      requiresAuth: false,
    });
  }

  registerPushToken(input: RegisterPushTokenRequest): Promise<RegisterPushTokenResponse> {
    const validated = RegisterPushTokenRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/notifications/token',
      method: 'POST',
      body: validated,
      responseSchema: RegisterPushTokenResponseSchema,
      requiresAuth: true,
    });
  }

  respondToMatch(matchId: string, input: MatchRespondRequest): Promise<MatchDecisionResponse> {
    const validated = MatchRespondRequestSchema.parse(input);
    return this.request({
      path: `/api/v1/matches/${encodeURIComponent(matchId)}/respond`,
      method: 'POST',
      body: validated,
      responseSchema: MatchDecisionResponseSchema,
      requiresAuth: true,
    });
  }

  listMatches(): Promise<MatchesListResponse> {
    return this.request({
      path: '/api/v1/matches',
      method: 'GET',
      responseSchema: MatchesListResponseSchema,
      requiresAuth: true,
    });
  }

  getMatchMessages(
    matchId: string,
    cursor?: string,
    limit: number = 30,
  ): Promise<PaginatedMessagesResponse> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) {
      params.set('cursor', cursor);
    }
    return this.request({
      path: `/api/v1/matches/${encodeURIComponent(matchId)}/messages?${params.toString()}`,
      method: 'GET',
      responseSchema: PaginatedMessagesResponseSchema,
      requiresAuth: true,
    });
  }

  sendMatchMessage(
    matchId: string,
    input: SendMessageRequest,
  ): Promise<SendMessageResponse> {
    const validated = SendMessageRequestSchema.parse(input);
    return this.request({
      path: `/api/v1/matches/${encodeURIComponent(matchId)}/messages`,
      method: 'POST',
      body: validated,
      responseSchema: SendMessageResponseSchema,
      requiresAuth: true,
    });
  }

  submitSafetyReport(
    input: CreateSafetyReportInput,
  ): Promise<CreateSafetyReportResponse> {
    const validated = CreateSafetyReportRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/safety/report',
      method: 'POST',
      body: validated,
      responseSchema: CreateSafetyReportResponseSchema,
      requiresAuth: true,
    });
  }

  unmatchAndBlock(
    input: UnmatchBlockInput,
  ): Promise<UnmatchBlockResponse> {
    const validated = UnmatchBlockRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/safety/unmatch-block',
      method: 'POST',
      body: validated,
      responseSchema: UnmatchBlockResponseSchema,
      requiresAuth: true,
    });
  }

  triggerSosAlert(
    input: TriggerSosInput,
  ): Promise<TriggerSosResponse> {
    const validated = TriggerSosRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/safety/sos',
      method: 'POST',
      body: validated,
      responseSchema: TriggerSosResponseSchema,
      requiresAuth: true,
    });
  }

  submitBuddyRating(
    input: CreateBuddyRatingInput,
  ): Promise<CreateBuddyRatingResponse> {
    const validated = CreateBuddyRatingRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/ratings',
      method: 'POST',
      body: validated,
      responseSchema: CreateBuddyRatingResponseSchema,
      requiresAuth: true,
    });
  }

  getMatchHistory(): Promise<MatchHistoryResponse> {
    return this.request({
      path: '/api/v1/matches/history',
      method: 'GET',
      responseSchema: MatchHistoryResponseSchema,
      requiresAuth: true,
    });
  }

  getProfileStats(): Promise<ProfileStatsResponse> {
    return this.request({
      path: '/api/v1/profile/stats',
      method: 'GET',
      responseSchema: ProfileStatsResponseSchema,
      requiresAuth: true,
    });
  }

  getProfileSettings(): Promise<ProfileSettingsResponse> {
    return this.request({
      path: '/api/v1/profile',
      method: 'GET',
      responseSchema: ProfileSettingsResponseSchema,
      requiresAuth: true,
    });
  }

  updateProfile(input: ProfileUpdateInput): Promise<ProfileUpdateResponse> {
    const validated = ProfileUpdateRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/profile',
      method: 'PATCH',
      body: validated,
      responseSchema: ProfileUpdateResponseSchema,
      requiresAuth: true,
    });
  }

  getConsents(): Promise<ConsentsResponse> {
    return this.request({
      path: '/api/v1/consents',
      method: 'GET',
      responseSchema: ConsentsResponseSchema,
      requiresAuth: true,
    });
  }

  updateConsents(input: UpdateConsentsInput): Promise<ConsentsResponse> {
    const validated = UpdateConsentsRequestSchema.parse(input);
    return this.request({
      path: '/api/v1/consents',
      method: 'PATCH',
      body: validated,
      responseSchema: ConsentsResponseSchema,
      requiresAuth: true,
    });
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  getCityPhoto(city: string): Promise<CityPhotoResponse> {
    const query = encodeURIComponent(city.trim());
    return this.request({
      path: `/api/v1/cities/photo?city=${query}`,
      method: 'GET',
      responseSchema: CityPhotoResponseSchema,
      requiresAuth: false,
    });
  }

  async getChatWebSocketUrl(): Promise<string | null> {
    const accessToken = await this.storage.getAccessToken();
    if (!accessToken) {
      return null;
    }
    const wsBase = this.baseUrl
      .replace(/^https:\/\//i, 'wss://')
      .replace(/^http:\/\//i, 'ws://');
    return `${wsBase}/api/v1/ws/chat?token=${encodeURIComponent(accessToken)}`;
  }

  /**
   * Uses `XMLHttpRequest` for `FormData` uploads when available (React Native iOS/Android
   * and browsers), avoiding `expo/fetch` multipart serialization issues on native URIs.
   */
  private sendFormDataWithXhr(
    url: string,
    method: string,
    headers: Record<string, string>,
    formData: FormData,
  ): Promise<Response> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() !== 'content-type') {
          xhr.setRequestHeader(key, value);
        }
      }
      xhr.onload = () => {
        resolve(
          new Response(xhr.responseText, {
            status: xhr.status || 200,
            statusText: xhr.statusText,
          }),
        );
      };
      xhr.onerror = () => {
        reject(new Error('Network request failed'));
      };
      xhr.ontimeout = () => {
        reject(new Error('Network request timed out'));
      };
      xhr.send(formData);
    });
  }
}
