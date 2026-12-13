import { Redirect, useRouter } from 'expo-router';
import { useRequireOnboardingUser } from '../../src/navigation/routeGuards';
import { ProfileSetupScreen } from '../../src/screens/ProfileSetupScreen';

export default function OnboardingProfileRoute() {
  const router = useRouter();
  const user = useRequireOnboardingUser();

  if (user === null) {
    return null;
  }

  if (
    user.role === 'incoming' &&
    user.nextOnboardingStep === 'learning_agreement'
  ) {
    return <Redirect href="/(onboarding)/learning-agreement" />;
  }

  return (
    <ProfileSetupScreen
      user={user}
      onOpenLearningAgreement={() => {
        router.push('/(onboarding)/learning-agreement');
      }}
    />
  );
}
