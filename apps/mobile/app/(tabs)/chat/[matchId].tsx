import { useLocalSearchParams, useRouter } from 'expo-router';
import { UuidSchema } from '@erasmus/shared';
import { useRequireAuthenticatedUser } from '../../../src/navigation/routeGuards';
import { ChatScreen } from '../../../src/screens/ChatScreen';

export default function ChatRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ matchId?: string | string[] }>();
  const user = useRequireAuthenticatedUser();

  if (user === null) {
    return null;
  }

  const rawMatchId = Array.isArray(params.matchId)
    ? params.matchId[0]
    : params.matchId;
  const parsed = UuidSchema.safeParse(rawMatchId);

  if (!parsed.success) {
    router.replace('/(tabs)/chats');
    return null;
  }

  return (
    <ChatScreen
      matchId={parsed.data}
      currentUserId={user.id}
      onBack={() => router.back()}
      onUnmatchedOrBlocked={() => router.replace('/(tabs)/chats')}
    />
  );
}
