import { useRouter } from 'expo-router';
import { LoginScreen } from '../../src/screens/LoginScreen';
import { useAuthStore } from '../../src/store/authStore';

export default function LoginRoute() {
  const router = useRouter();
  const resetPreGuide = useAuthStore((s) => s.resetPreGuide);

  return (
    <LoginScreen
      onGoToSignUp={() => {
        router.push('/(public)/register');
      }}
      onForgotPassword={() => {
        router.push('/(public)/forgot-password');
      }}
      onViewPreGuide={() => {
        resetPreGuide();
        router.replace('/(public)/pre-guide');
      }}
    />
  );
}
