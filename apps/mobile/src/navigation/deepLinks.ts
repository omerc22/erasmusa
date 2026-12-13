import { z } from 'zod';
import {
  MatchDeepLinkParamsSchema,
  StudidCallbackParamsSchema,
  UuidSchema,
} from '@erasmus/shared';

export type ValidatedDeepLinkResult =
  | {
      readonly ok: true;
      readonly targetRoute:
        | '/(verification)/pending'
        | '/(tabs)'
        | '/(tabs)/chats'
        | `/(tabs)/chat/${string}`;
    }
  | {
      readonly ok: false;
      readonly fallbackRoute: '/';
      readonly reason: 'unsupported_scheme' | 'invalid_route' | 'invalid_params';
    };

const ALLOWED_CUSTOM_SCHEMES = new Set(['erasmusa:']);
const ALLOWED_UNIVERSAL_HOSTS = new Set([
  'erasmusa.app',
  'www.erasmusa.app',
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
]);

const StudidOptionalVerificationQuerySchema = z.strictObject({
  state: z.string().min(16).max(256).optional(),
  verificationId: UuidSchema.optional(),
});

/**
 * Centralized Zod validator for all incoming Universal and Deep Links (`erasmusa://...`).
 * Rejects malformed, untrusted, or unknown schemes/routes safely to the default route (`/`).
 */
export function parseIncomingDeepLink(rawUrl: string): ValidatedDeepLinkResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, fallbackRoute: '/', reason: 'invalid_route' };
  }

  const protocol = parsed.protocol.toLowerCase();
  const isCustomScheme = ALLOWED_CUSTOM_SCHEMES.has(protocol);
  const isAllowedUniversal =
    (protocol === 'https:' || protocol === 'http:') &&
    ALLOWED_UNIVERSAL_HOSTS.has(parsed.hostname.toLowerCase());

  if (!isCustomScheme && !isAllowedUniversal) {
    return { ok: false, fallbackRoute: '/', reason: 'unsupported_scheme' };
  }

  // For custom scheme `erasmusa://chat/<uuid>`, hostname is `chat` and pathname is `/<uuid>`.
  // For universal links `https://erasmusa.app/chat/<uuid>`, segments come from pathname.
  const rawSegments = isCustomScheme
    ? [parsed.hostname, ...parsed.pathname.split('/')]
    : parsed.pathname.split('/');

  const segments = rawSegments
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const root = segments[0]?.toLowerCase();

  if (root === 'studid-callback' || root === 'pending') {
    const state = parsed.searchParams.get('state') ?? undefined;
    const verificationId =
      parsed.searchParams.get('verificationId') ?? undefined;

    if (state !== undefined) {
      const checked = StudidCallbackParamsSchema.safeParse({
        state,
        ...(verificationId !== undefined ? { verificationId } : {}),
      });
      if (!checked.success) {
        return { ok: false, fallbackRoute: '/', reason: 'invalid_params' };
      }
    } else if (verificationId !== undefined) {
      const checked = StudidOptionalVerificationQuerySchema.safeParse({
        verificationId,
      });
      if (!checked.success) {
        return { ok: false, fallbackRoute: '/', reason: 'invalid_params' };
      }
    }

    return { ok: true, targetRoute: '/(verification)/pending' };
  }

  if (root === 'chat') {
    const candidateId = segments[1] ?? parsed.searchParams.get('matchId') ?? '';
    const checked = MatchDeepLinkParamsSchema.safeParse({
      matchId: candidateId,
    });
    if (!checked.success) {
      return { ok: false, fallbackRoute: '/', reason: 'invalid_params' };
    }
    return { ok: true, targetRoute: `/(tabs)/chat/${checked.data.matchId}` };
  }

  if (root === 'chats') {
    return { ok: true, targetRoute: '/(tabs)/chats' };
  }

  if (root === 'match' || root === 'matches') {
    const candidateId = segments[1];
    if (candidateId !== undefined) {
      const checked = MatchDeepLinkParamsSchema.safeParse({
        matchId: candidateId,
      });
      if (!checked.success) {
        return { ok: false, fallbackRoute: '/', reason: 'invalid_params' };
      }
    }
    return { ok: true, targetRoute: '/(tabs)' };
  }

  return { ok: false, fallbackRoute: '/', reason: 'invalid_route' };
}
