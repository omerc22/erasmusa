import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { LoginRequestSchema } from '@erasmus/shared';
import { useAppTranslation } from '../i18n';
import { ApiClientError } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import {
  getPalette,
  layout,
  spacing,
  typography,
} from '../theme/tokens';
import { PillButton } from '../components/ui/PillButton';
import { StatusBanner } from '../components/ui/StatusBanner';
import { TextField } from '../components/ui/TextField';

export interface LoginScreenProps {
  readonly onGoToSignUp: () => void;
  readonly onViewPreGuide: () => void;
  readonly onForgotPassword?: () => void;
}

interface LoginFieldErrors {
  email?: string;
  password?: string;
}

export function LoginScreen({
  onGoToSignUp,
  onViewPreGuide,
  onForgotPassword,
}: LoginScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();
  const login = useAuthStore((s) => s.login);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setFormError(null);
    setFieldErrors({});

    const parsed = LoginRequestSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: LoginFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const pathKey = issue.path[0];
        if (pathKey === 'email') {
          nextErrors.email = t('auth.errors.invalidEmail');
        } else if (pathKey === 'password') {
          nextErrors.password = t('auth.errors.passwordRequired');
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 0) {
          setFormError(t('common.states.errorOffline'));
        } else if (error.code === 'ACCOUNT_RESTRICTED') {
          setFormError(t('auth.errors.accountRestricted'));
        } else if (error.code === 'UNAUTHORIZED') {
          setFormError(t('auth.errors.invalidCredentials'));
        } else {
          setFormError(error.message);
        }
        if (error.fieldErrors) {
          const serverErrors: LoginFieldErrors = {};
          const emailMsg = error.fieldErrors.email?.[0];
          const passwordMsg = error.fieldErrors.password?.[0];
          if (emailMsg) serverErrors.email = emailMsg;
          if (passwordMsg) serverErrors.password = passwordMsg;
          setFieldErrors(serverErrors);
        }
      } else {
        setFormError(t('common.states.errorGeneric'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.frame}>
            <View style={styles.header}>
              <Text style={[styles.wordmark, { color: theme.primary }]}>
                {t('app.name')}
              </Text>
              <Text
                accessibilityRole="header"
                style={[styles.title, { color: theme.textPrimary }]}
              >
                {t('auth.loginTitle')}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                {t('auth.loginSubtitle')}
              </Text>
            </View>

            {formError ? (
              <StatusBanner message={formError} tone="error" />
            ) : null}

            <View style={styles.form}>
              <TextField
                label={t('auth.emailLabel')}
                placeholder={t('auth.emailPlaceholder')}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                editable={!submitting}
                errorText={fieldErrors.email}
                testID="login-email-input"
              />

              <TextField
                label={t('auth.passwordLabel')}
                placeholder={t('auth.passwordLoginPlaceholder')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                textContentType="password"
                editable={!submitting}
                errorText={fieldErrors.password}
                testID="login-password-input"
              />
            </View>

            <View style={styles.actions}>
              <PillButton
                label={t('auth.loginSubmit')}
                loadingLabel={t('auth.loginSubmitting')}
                loading={submitting}
                onPress={() => void handleSubmit()}
                testID="login-submit-button"
              />

              <PillButton
                label={`${t('auth.noAccountPrompt')} ${t('auth.goToSignUp')}`}
                variant="secondary"
                disabled={submitting}
                onPress={onGoToSignUp}
                testID="login-go-register"
              />

              {onForgotPassword ? (
                <PillButton
                  label={t('auth.forgotPasswordLink')}
                  variant="ghost"
                  disabled={submitting}
                  onPress={onForgotPassword}
                  testID="login-forgot-password"
                />
              ) : null}

              <PillButton
                label={t('auth.viewPreGuide')}
                variant="ghost"
                disabled={submitting}
                onPress={onViewPreGuide}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[8],
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    width: '100%',
    maxWidth: layout.maxFormWidth,
    gap: spacing[6],
  },
  header: {
    gap: spacing[2],
  },
  wordmark: {
    ...typography.h2,
    letterSpacing: -0.4,
  },
  title: {
    ...typography.display,
    fontSize: 30,
    lineHeight: 36,
  },
  subtitle: {
    ...typography.body,
  },
  form: {
    gap: spacing[4],
  },
  actions: {
    gap: spacing[3],
    paddingTop: spacing[2],
  },
});
