import { useRouter } from 'expo-router';
import { useRequireAuthenticatedUser } from '../../src/navigation/routeGuards';
import { MatchesListScreen } from '../../src/screens/MatchesListScreen';

export default function ChatsListRoute() {
  const router = useRouter();
  const user = useRequireAuthenticatedUser();

  if (user === null) {
    return null;
  }

  return (
    <MatchesListScreen
      onOpenChat={(matchId) => router.push(`/(tabs)/chat/${matchId}`)}
      onOpenMatchTab={() => router.replace('/(tabs)')}
    />
  );
}
