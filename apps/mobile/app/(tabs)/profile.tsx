import { useRouter } from 'expo-router';
import { useRequireAuthenticatedUser } from '../../src/navigation/routeGuards';
import { ProfileScreen } from '../../src/screens/ProfileScreen';
import { useAuthStore } from '../../src/store/authStore';

export default function ProfileTabRoute() {
  const router = useRouter();
  const user = useRequireAuthenticatedUser();
  const logout = useAuthStore((s) => s.logout);

  if (user === null) {
    return null;
  }

  return (
    <ProfileScreen
      user={user}
      onSignOut={logout}
      onOpenBuddyHistory={() => router.push('/(tabs)/buddy-history')}
      onOpenEditProfile={() => router.push('/(tabs)/edit-profile')}
      onOpenEmergencyContacts={() => router.push('/(tabs)/edit-profile')}
      onOpenDisplayNamePrivacy={() => router.push('/(tabs)/privacy-settings')}
      onOpenPrivacyPermissions={() => router.push('/(tabs)/privacy-settings')}
    />
  );
}
