import { useEffect } from 'react';
import * as Linking from 'expo-linking';
import { Stack, useRouter } from 'expo-router';
import '../src/i18n';
import { parseIncomingDeepLink } from '../src/navigation/deepLinks';
import { useAuthRouteGuard } from '../src/navigation/routeGuards';
import { useAuthStore } from '../src/store/authStore';

export default function RootLayout() {
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const router = useRouter();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const handleIncomingUrl = (rawUrl: string | null) => {
      if (!rawUrl || !rawUrl.toLowerCase().startsWith('erasmusa://')) {
        return;
      }
      const validated = parseIncomingDeepLink(rawUrl);
      if (validated.ok) {
        router.replace(validated.targetRoute);
      } else {
        router.replace(validated.fallbackRoute);
      }
    };

    void Linking.getInitialURL().then(handleIncomingUrl);
    const subscription = Linking.addEventListener('url', ({ url }) => {
      handleIncomingUrl(url);
    });

    return () => {
      subscription.remove();
    };
  }, [router]);

  useAuthRouteGuard();

  return <Stack screenOptions={{ headerShown: false }} />;
}
