import { Redirect, Stack } from 'expo-router';
import { ScreenLoadingSkeleton } from '../../src/components/ui/SkeletonBlock';
import { resolveAuthRedirect } from '../../src/navigation/routeGuards';
import { useAuthStore } from '../../src/store/authStore';

export default function PublicLayout() {
  const authState = useAuthStore((s) => s.authState);
  const preGuideSkipped = useAuthStore((s) => s.preGuideSkipped);

  if (authState.status === 'loading') {
    return <ScreenLoadingSkeleton />;
  }

  if (authState.status !== 'unauthenticated') {
    const redirectTarget = resolveAuthRedirect(
      authState,
      '(public)',
      preGuideSkipped,
    );
    return redirectTarget ? <Redirect href={redirectTarget} /> : null;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
