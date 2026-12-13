import { useRouter } from 'expo-router';
import { useRequireAuthenticatedUser } from '../../src/navigation/routeGuards';
import { BuddyHistoryScreen } from '../../src/screens/BuddyHistoryScreen';

export default function BuddyHistoryRoute() {
  const router = useRouter();
  const user = useRequireAuthenticatedUser();

  if (user === null) {
    return null;
  }

  return <BuddyHistoryScreen onBack={() => router.back()} />;
}
