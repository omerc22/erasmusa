import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { ApiEnvironment } from '@erasmus/config';
import { UuidSchema } from '@erasmus/shared';
import { AppHttpException } from '../common/app-error.js';
import { API_CONFIG_TOKEN } from '../db/rds-pool.js';

export const STUDID_HTTP_FETCH_TOKEN = Symbol('STUDID_HTTP_FETCH_TOKEN');

export type StudidFetchLike = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

/**
 * Official Studid OpenAPI 3.0 response schemas (`https://api.studid.io/openapi.json`).
 */
export const StudidCreateVerificationResponseSchema = z.object({
  id: UuidSchema,
  link: z.url(),
});
export type StudidCreateVerificationResponse = z.infer<
  typeof StudidCreateVerificationResponseSchema
>;

export const StudidSessionObjectSchema = z.object({
  authIdentifier: z.string().nullable(),
  authIdentifierType: z
    .enum(['pairwise-id', 'persistent-nameid'])
    .nullable(),
  entityId: z.string().min(1),
  affiliations: z.array(z.string()),
  test: z.boolean(),
});
export type StudidSessionObject = z.infer<typeof StudidSessionObjectSchema>;

export const StudidCheckVerificationResponseSchema = z.object({
  id: z.string().min(1),
  created: z.string().min(1),
  session: StudidSessionObjectSchema.nullable(),
});
export type StudidCheckVerificationResponse = z.infer<
  typeof StudidCheckVerificationResponseSchema
>;

export const StudidEntityInfoResponseSchema = z.object({
  entityID: z.string().min(1),
  country: z.string().optional(),
  type: z.enum(['test', 'live']).optional(),
  uiInfo: z
    .object({
      displayNames: z
        .array(
          z.object({
            lang: z.string(),
            value: z.string().min(1),
          }),
        )
        .optional(),
    })
    .optional(),
});

export interface StudidEntityMetadata {
  readonly displayName: string | null;
  readonly countryCode: string | null;
}

export interface CreateStudidSessionParams {
  readonly secretToken: string;
  readonly redirectUrl: string;
  readonly serviceName: string;
}

/**
 * Normalizes `STUDID_API_BASE_URL` so both `https://api.studid.io` and
 * `https://api.studid.io/v2` resolve cleanly to `https://api.studid.io`.
 */
export function normalizeStudidApiOrigin(configuredUrl: string): string {
  return configuredUrl.replace(/\/+$/, '').replace(/\/v2$/i, '');
}

/**
 * Official Studid v2 API client (`POST /v2/auth/verification`,
 * `GET /v2/auth/verification/{id}`, `GET /v2/entities/{id}`).
 * `secretToken` never leaves the backend.
 */
@Injectable()
export class StudidProxyClient {
  private readonly apiOrigin: string;
  private readonly fetchFn: StudidFetchLike;

  constructor(
    @Inject(API_CONFIG_TOKEN)
    private readonly config: ApiEnvironment,
    @Inject(STUDID_HTTP_FETCH_TOKEN)
    fetchFn?: StudidFetchLike,
  ) {
    this.apiOrigin = normalizeStudidApiOrigin(config.STUDID_API_BASE_URL);
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init));
  }

  async createVerification(
    params: CreateStudidSessionParams,
  ): Promise<StudidCreateVerificationResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.STUDID_REQUEST_TIMEOUT_MS,
    );

    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.apiOrigin}/v2/auth/verification`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            secretToken: params.secretToken,
            redirectUrl: params.redirectUrl,
            serviceName: params.serviceName,
          }),
          signal: controller.signal,
        },
      );
    } catch {
      throw new AppHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'INTERNAL_ERROR',
        'Studid verification service is temporarily unavailable. Please try again shortly.',
      );
    } finally {
      clearTimeout(timeout);
    }

    if (response.status === 429) {
      throw new AppHttpException(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMITED',
        'Studid verification rate limit reached. Please wait a moment and try again.',
      );
    }

    if (response.status >= 500) {
      throw new AppHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'INTERNAL_ERROR',
        'Studid verification service is temporarily unavailable. Please try again shortly.',
      );
    }

    if (!response.ok) {
      throw new AppHttpException(
        HttpStatus.BAD_GATEWAY,
        'INTERNAL_ERROR',
        'Unable to create Studid verification session. Check callback URL configuration.',
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new AppHttpException(
        HttpStatus.BAD_GATEWAY,
        'INTERNAL_ERROR',
        'Invalid JSON received from Studid verification endpoint.',
      );
    }

    const parsed = StudidCreateVerificationResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new AppHttpException(
        HttpStatus.BAD_GATEWAY,
        'INTERNAL_ERROR',
        'Unexpected response schema from Studid verification endpoint.',
      );
    }

    return parsed.data;
  }

  async getVerificationStatus(
    verificationId: string,
    secretToken: string,
  ): Promise<StudidCheckVerificationResponse | 'not_found_or_expired'> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.STUDID_REQUEST_TIMEOUT_MS,
    );

    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.apiOrigin}/v2/auth/verification/${encodeURIComponent(verificationId)}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${secretToken}`,
          },
          signal: controller.signal,
        },
      );
    } catch {
      throw new AppHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'INTERNAL_ERROR',
        'Studid verification status check failed due to upstream timeout.',
      );
    } finally {
      clearTimeout(timeout);
    }

    if (response.status === 404 || response.status === 410) {
      return 'not_found_or_expired';
    }

    if (response.status === 429) {
      throw new AppHttpException(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMITED',
        'Studid status rate limit reached. Please wait a few seconds.',
      );
    }

    if (response.status >= 500) {
      throw new AppHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'INTERNAL_ERROR',
        'Studid verification service is temporarily unavailable.',
      );
    }

    if (!response.ok) {
      throw new AppHttpException(
        HttpStatus.BAD_GATEWAY,
        'INTERNAL_ERROR',
        'Studid rejected verification status inquiry.',
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new AppHttpException(
        HttpStatus.BAD_GATEWAY,
        'INTERNAL_ERROR',
        'Invalid JSON received from Studid status endpoint.',
      );
    }

    const parsed = StudidCheckVerificationResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new AppHttpException(
        HttpStatus.BAD_GATEWAY,
        'INTERNAL_ERROR',
        'Unexpected payload from Studid status endpoint.',
      );
    }

    return parsed.data;
  }

  /**
   * Resolves human-readable institution display name via `GET /v2/entities/{id}`.
   * Non-fatal if the entity metadata endpoint returns 404 or times out.
   */
  async fetchEntityMetadata(entityId: string): Promise<StudidEntityMetadata> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.STUDID_REQUEST_TIMEOUT_MS,
    );

    try {
      const response = await this.fetchFn(
        `${this.apiOrigin}/v2/entities/${encodeURIComponent(entityId)}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        },
      );

      if (!response.ok) {
        return { displayName: null, countryCode: null };
      }

      const rawJson: unknown = await response.json();
      const parsed = StudidEntityInfoResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        return { displayName: null, countryCode: null };
      }

      const names = parsed.data.uiInfo?.displayNames ?? [];
      const englishName = names.find(
        (entry) => entry.lang.toLowerCase() === 'en',
      );
      const chosenName = englishName?.value ?? names[0]?.value ?? null;

      return {
        displayName: chosenName,
        countryCode: parsed.data.country ?? null,
      };
    } catch {
      return { displayName: null, countryCode: null };
    } finally {
      clearTimeout(timeout);
    }
  }
}
