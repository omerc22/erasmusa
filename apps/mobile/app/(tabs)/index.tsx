import { useRouter } from 'expo-router';
import { useRequireAuthenticatedUser } from '../../src/navigation/routeGuards';
import { MatchScreen } from '../../src/screens/MatchScreen';

export default function AuthenticatedHomeRoute() {
  const router = useRouter();
  const user = useRequireAuthenticatedUser();

  if (user === null) {
    return null;
  }

  return (
    <MatchScreen
      user={user}
      onOpenChat={(matchId) => router.push(`/(tabs)/chat/${matchId}`)}
    />
  );
}
