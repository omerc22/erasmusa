import { useRouter } from 'expo-router';
import { useRequirePendingVerification } from '../../src/navigation/routeGuards';
import { StudidVerifyScreen } from '../../src/screens/StudidVerifyScreen';

export default function PendingVerificationRoute() {
  const router = useRouter();
  const pending = useRequirePendingVerification();

  if (pending === null) {
    return null;
  }

  return (
    <StudidVerifyScreen
      email={pending.email}
      onChangeRole={() => {
        router.push('/(verification)/role-select');
      }}
    />
  );
}
