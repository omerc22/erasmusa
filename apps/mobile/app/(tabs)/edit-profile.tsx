import { useRouter } from 'expo-router';
import { useRequireAuthenticatedUser } from '../../src/navigation/routeGuards';
import { EditProfileScreen } from '../../src/screens/EditProfileScreen';

export default function EditProfileRoute() {
  const router = useRouter();
  const user = useRequireAuthenticatedUser();

  if (user === null) {
    return null;
  }

  return <EditProfileScreen user={user} onBack={() => router.back()} />;
}
