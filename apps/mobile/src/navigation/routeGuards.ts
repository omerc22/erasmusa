import { useEffect } from 'react';
import { useRouter, useSegments } from 'expo-router';
import type { PartialUser, VerifiedUser } from '@erasmus/shared';
import { useAuthStore } from '../store/authStore';
import { resolveAuthRedirect } from './guardLogic';

export {
  canAccessRouteGroup,
  resolveAuthRedirect,
  type AuthRouteGroup,
  type GuardedHref,
} from './guardLogic';

/**
 * Navigation-level route guard mounted in the root Expo Router layout.
 */
export function useAuthRouteGuard(): void {
  const authState = useAuthStore((s) => s.authState);
  const preGuideSkipped = useAuthStore((s) => s.preGuideSkipped);
  const segments = useSegments();
  const router = useRouter();

  const currentGroup = segments[0];

  useEffect(() => {
    const redirectTarget = resolveAuthRedirect(
      authState,
      currentGroup,
      preGuideSkipped,
    );
    if (redirectTarget !== null) {
      router.replace(redirectTarget);
    }
  }, [authState, currentGroup, preGuideSkipped, router]);
}

/**
 * Type-level guard hooks narrowing `MobileAuthState` for protected route groups.
 */
export function useRequirePendingVerification(): { email: string } | null {
  const authState = useAuthStore((s) => s.authState);
  if (authState.status !== 'pending_edu_verification') {
    return null;
  }
  return { email: authState.email };
}

export function useRequireOnboardingUser(): PartialUser | null {
  const authState = useAuthStore((s) => s.authState);
  if (authState.status !== 'onboarding') {
    return null;
  }
  return authState.user;
}

export function useRequireAuthenticatedUser(): VerifiedUser | null {
  const authState = useAuthStore((s) => s.authState);
  if (authState.status !== 'authenticated') {
    return null;
  }
  return authState.user;
}
