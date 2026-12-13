import { useRouter } from 'expo-router';
import { RoleSelectScreen } from '../../src/screens/RoleSelectScreen';
import { useRequirePendingVerification } from '../../src/navigation/routeGuards';

export default function RoleSelectRoute() {
  const router = useRouter();
  const pending = useRequirePendingVerification();

  if (pending === null) {
    return null;
  }

  return (
    <RoleSelectScreen
      onRoleSaved={() => {
        router.replace('/(verification)/pending');
      }}
    />
  );
}
