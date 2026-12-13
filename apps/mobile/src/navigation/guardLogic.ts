import type { MobileAuthState } from '../store/authStore';

export type AuthRouteGroup =
  | '(public)'
  | '(verification)'
  | '(onboarding)'
  | '(tabs)';

export type GuardedHref =
  | '/(public)/pre-guide'
  | '/(public)/login'
  | '/(verification)/pending'
  | '/(onboarding)'
  | '/(tabs)';

/**
 * Pure, deterministic route guard checking whether a given `MobileAuthState`
 * is permitted inside a top-level Expo Router route group.
 *
 * Security invariant:
 * - Unauthenticated & pending_edu_verification users can NEVER enter `(onboarding)` or `(tabs)`.
 * - Onboarding users can NEVER enter `(tabs)`.
 */
export function canAccessRouteGroup(
  authState: MobileAuthState,
  group: string | undefined,
): boolean {
  switch (authState.status) {
    case 'loading':
      return false;
    case 'unauthenticated':
      return group === '(public)';
    case 'pending_edu_verification':
      return group === '(verification)';
    case 'onboarding':
      return group === '(onboarding)';
    case 'authenticated':
      return group === '(tabs)';
  }
}

/**
 * Computes the mandatory redirect target when the current route group does not
 * match the user's `MobileAuthState`. Returns `null` when no redirect is needed.
 */
export function resolveAuthRedirect(
  authState: MobileAuthState,
  currentGroup: string | undefined,
  preGuideSkipped: boolean,
): GuardedHref | null {
  if (authState.status === 'loading') {
    return null;
  }

  if (canAccessRouteGroup(authState, currentGroup)) {
    return null;
  }

  switch (authState.status) {
    case 'unauthenticated':
      return preGuideSkipped ? '/(public)/login' : '/(public)/pre-guide';
    case 'pending_edu_verification':
      return '/(verification)/pending';
    case 'onboarding':
      return '/(onboarding)';
    case 'authenticated':
      return '/(tabs)';
  }
}
