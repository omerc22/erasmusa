import { useRouter } from 'expo-router';
import { RegisterScreen } from '../../src/screens/RegisterScreen';
import { useAuthStore } from '../../src/store/authStore';

export default function RegisterRoute() {
  const router = useRouter();
  const resetPreGuide = useAuthStore((s) => s.resetPreGuide);

  return (
    <RegisterScreen
      onGoToLogin={() => {
        router.replace('/(public)/login');
      }}
      onViewPreGuide={() => {
        resetPreGuide();
        router.replace('/(public)/pre-guide');
      }}
    />
  );
}
