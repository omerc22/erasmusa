import { useRouter } from 'expo-router';
import { PreGuideScreen } from '../../src/screens/PreGuideScreen';
import { useAuthStore } from '../../src/store/authStore';

export default function PreGuideRoute() {
  const router = useRouter();
  const skipPreGuide = useAuthStore((s) => s.skipPreGuide);

  return (
    <PreGuideScreen
      onSkip={() => {
        skipPreGuide();
        router.replace('/(public)/login');
      }}
      onContinueToSignUp={() => {
        skipPreGuide();
        router.replace('/(public)/register');
      }}
      onGoToLogin={() => {
        skipPreGuide();
        router.replace('/(public)/login');
      }}
    />
  );
}
