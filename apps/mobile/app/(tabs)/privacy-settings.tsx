import { useRouter } from 'expo-router';
import { useRequireAuthenticatedUser } from '../../src/navigation/routeGuards';
import { PrivacySettingsScreen } from '../../src/screens/PrivacySettingsScreen';

export default function PrivacySettingsRoute() {
  const router = useRouter();
  const user = useRequireAuthenticatedUser();

  if (user === null) {
    return null;
  }

  return <PrivacySettingsScreen user={user} onBack={() => router.back()} />;
}
