import { StyleSheet, View } from 'react-native';
import { Redirect, Stack } from 'expo-router';
import { BottomTabBar } from '../../src/components/navigation/BottomTabBar';
import { ScreenLoadingSkeleton } from '../../src/components/ui/SkeletonBlock';
import { resolveAuthRedirect } from '../../src/navigation/routeGuards';
import { useAuthStore } from '../../src/store/authStore';

export default function TabsLayout() {
  const authState = useAuthStore((s) => s.authState);
  const preGuideSkipped = useAuthStore((s) => s.preGuideSkipped);

  if (authState.status === 'loading') {
    return <ScreenLoadingSkeleton />;
  }

  if (authState.status !== 'authenticated') {
    const redirectTarget = resolveAuthRedirect(
      authState,
      '(tabs)',
      preGuideSkipped,
    );
    return redirectTarget ? <Redirect href={redirectTarget} /> : null;
  }

  return (
    <View style={styles.root}>
      <View style={styles.content}>
        <Stack screenOptions={{ headerShown: false, animation: 'none' }} />
      </View>
      <BottomTabBar />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
});
