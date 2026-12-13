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
import {
  ForgotPasswordRequestSchema,
  ResetPasswordRequestSchema,
} from '@erasmus/shared';
import { PillButton } from '../components/ui/PillButton';
import { StatusBanner } from '../components/ui/StatusBanner';
import { TextField } from '../components/ui/TextField';
import { useAppTranslation } from '../i18n';
import { apiClient, ApiClientError } from '../lib/api';
import {
  getPalette,
  layout,
  spacing,
  typography,
} from '../theme/tokens';

export interface ForgotPasswordScreenProps {
  readonly onBackToLogin: () => void;
}

export function ForgotPasswordScreen({
  onBackToLogin,
}: ForgotPasswordScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();

  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [emailError, setEmailError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerInfo, setBannerInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSendCode = async () => {
    setEmailError(null);
    setBannerError(null);
    setBannerInfo(null);

    const parsed = ForgotPasswordRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailError(t('auth.errors.invalidEmail'));
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.forgotPassword(parsed.data);
      setBannerInfo(t('auth.forgotPassword.codeSentBanner'));
      setStep('reset');
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 0) {
        setBannerError(t('common.states.errorOffline'));
      } else {
        setBannerError(
          error instanceof Error ? error.message : t('common.states.errorGeneric'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    setCodeError(null);
    setPasswordError(null);
    setBannerError(null);

    const parsed = ResetPasswordRequestSchema.safeParse({
      email,
      code,
      newPassword,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'code') {
          setCodeError(t('auth.forgotPassword.invalidCode'));
        } else if (key === 'newPassword') {
          setPasswordError(t('auth.errors.passwordTooShort'));
        } else if (key === 'email') {
          setEmailError(t('auth.errors.invalidEmail'));
        }
      }
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.resetPassword(parsed.data);
      setBannerInfo(t('auth.forgotPassword.successBanner'));
      setStep('done');
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 0) {
        setBannerError(t('common.states.errorOffline'));
      } else {
        setBannerError(
          error instanceof Error ? error.message : t('common.states.errorGeneric'),
        );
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
                {t('auth.forgotPassword.title')}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                {t('auth.forgotPassword.subtitle')}
              </Text>
            </View>

            {bannerError ? (
              <StatusBanner message={bannerError} tone="error" />
            ) : null}

            {bannerInfo ? (
              <StatusBanner
                message={bannerInfo}
                tone={step === 'done' ? 'success' : 'info'}
              />
            ) : null}

            {step === 'request' ? (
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
                  errorText={emailError}
                  testID="forgot-email-input"
                />

                <PillButton
                  label={t('auth.forgotPassword.sendCodeAction')}
                  loadingLabel={t('auth.forgotPassword.sendingCodeAction')}
                  loading={submitting}
                  onPress={() => void handleSendCode()}
                  testID="forgot-send-code-button"
                />
              </View>
            ) : step === 'reset' ? (
              <View style={styles.form}>
                <TextField
                  label={t('auth.forgotPassword.codeLabel')}
                  placeholder={t('auth.forgotPassword.codePlaceholder')}
                  value={code}
                  onChangeText={(val) => setCode(val.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  editable={!submitting}
                  errorText={codeError}
                  testID="forgot-code-input"
                />

                <TextField
                  label={t('auth.forgotPassword.newPasswordLabel')}
                  placeholder={t('auth.forgotPassword.newPasswordPlaceholder')}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  textContentType="newPassword"
                  editable={!submitting}
                  errorText={passwordError}
                  testID="forgot-new-password-input"
                />

                <PillButton
                  label={t('auth.forgotPassword.resetAction')}
                  loadingLabel={t('auth.forgotPassword.resettingAction')}
                  loading={submitting}
                  onPress={() => void handleResetPassword()}
                  testID="forgot-reset-button"
                />
              </View>
            ) : (
              <PillButton
                label={t('auth.forgotPassword.backToLogin')}
                onPress={onBackToLogin}
              />
            )}

            {step !== 'done' ? (
              <PillButton
                label={t('auth.forgotPassword.backToLogin')}
                variant="ghost"
                disabled={submitting}
                onPress={onBackToLogin}
              />
            ) : null}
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
    fontSize: 28,
    lineHeight: 34,
  },
  subtitle: {
    ...typography.body,
  },
  form: {
    gap: spacing[4],
  },
});
