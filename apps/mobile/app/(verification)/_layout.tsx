import { Redirect, Stack } from 'expo-router';
import { ScreenLoadingSkeleton } from '../../src/components/ui/SkeletonBlock';
import { resolveAuthRedirect } from '../../src/navigation/routeGuards';
import { useAuthStore } from '../../src/store/authStore';

export default function VerificationLayout() {
  const authState = useAuthStore((s) => s.authState);
  const preGuideSkipped = useAuthStore((s) => s.preGuideSkipped);

  if (authState.status === 'loading') {
    return <ScreenLoadingSkeleton />;
  }

  if (authState.status !== 'pending_edu_verification') {
    const redirectTarget = resolveAuthRedirect(
      authState,
      '(verification)',
      preGuideSkipped,
    );
    return redirectTarget ? <Redirect href={redirectTarget} /> : null;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
