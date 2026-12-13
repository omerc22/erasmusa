import { useRouter } from 'expo-router';
import { useRequireOnboardingUser } from '../../src/navigation/routeGuards';
import { LearningAgreementScreen } from '../../src/screens/LearningAgreementScreen';

export default function LearningAgreementRoute() {
  const router = useRouter();
  const user = useRequireOnboardingUser();

  if (user === null) {
    return null;
  }

  return (
    <LearningAgreementScreen
      userEmail={user.email}
      onCompleted={() => {
        router.replace('/(onboarding)');
      }}
    />
  );
}
