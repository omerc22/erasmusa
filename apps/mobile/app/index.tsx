import { Redirect } from 'expo-router';
import { ScreenLoadingSkeleton } from '../src/components/ui/SkeletonBlock';
import { resolveAuthRedirect } from '../src/navigation/routeGuards';
import { useAuthStore } from '../src/store/authStore';

export default function IndexGate() {
  const authState = useAuthStore((s) => s.authState);
  const preGuideSkipped = useAuthStore((s) => s.preGuideSkipped);

  if (authState.status === 'loading') {
    return <ScreenLoadingSkeleton />;
  }

  const target = resolveAuthRedirect(authState, undefined, preGuideSkipped);
  if (target !== null) {
    return <Redirect href={target} />;
  }

  return <ScreenLoadingSkeleton />;
}
