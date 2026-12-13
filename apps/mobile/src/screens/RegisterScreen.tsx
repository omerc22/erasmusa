import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Check, Compass, GraduationCap } from 'lucide-react-native';
import {
  CURRENT_POLICY_VERSION,
  RegisterRequestSchema,
  type UserRole,
} from '@erasmus/shared';
import { useAppTranslation } from '../i18n';
import { ApiClientError } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import {
  borderWidth,
  getCardElevation,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';
import { CheckboxRow } from '../components/ui/CheckboxRow';
import { LegalDocumentModal } from '../components/ui/LegalDocumentModal';
import { PillButton } from '../components/ui/PillButton';
import { StatusBanner } from '../components/ui/StatusBanner';
import { TextField } from '../components/ui/TextField';
import type { LegalDocumentType } from '../content/legal/legalDocuments';

export interface RegisterScreenProps {
  readonly onGoToLogin: () => void;
  readonly onViewPreGuide: () => void;
}

interface RegisterFieldErrors {
  email?: string;
  password?: string;
  privacyNotice?: string;
}

export function RegisterScreen({
  onGoToLogin,
  onViewPreGuide,
}: RegisterScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();
  const register = useAuthStore((s) => s.register);

  const [role, setRole] = useState<UserRole>('incoming');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // KVKK / GDPR: Separate checkboxes; all opt-ins MUST start unchecked.
  const [privacyNoticeRead, setPrivacyNoticeRead] = useState(false);
  const [explicitLocationMatching, setExplicitLocationMatching] =
    useState(false);
  const [explicitCrossBorderTransfer, setExplicitCrossBorderTransfer] =
    useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  const [legalModalDoc, setLegalModalDoc] =
    useState<LegalDocumentType | null>(null);
  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setFormError(null);
    setFieldErrors({});

    const parsed = RegisterRequestSchema.safeParse({
      email,
      password,
      role,
      policy_version: CURRENT_POLICY_VERSION,
      privacy_notice_read: privacyNoticeRead,
      explicit_location_matching: explicitLocationMatching,
      explicit_cross_border_transfer: explicitCrossBorderTransfer,
      marketing_opt_in: marketingOptIn,
    });

    if (!parsed.success) {
      const nextErrors: RegisterFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'email') {
          nextErrors.email = t('auth.errors.invalidEmail');
        } else if (key === 'password') {
          nextErrors.password = t('auth.errors.passwordTooShort');
        } else if (key === 'privacy_notice_read') {
          nextErrors.privacyNotice = t('auth.errors.privacyNoticeRequired');
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await register(parsed.data);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 0) {
          setFormError(t('common.states.errorOffline'));
        } else if (error.code === 'CONFLICT') {
          setFormError(t('auth.errors.emailTaken'));
        } else {
          setFormError(error.message);
        }
        if (error.fieldErrors) {
          const serverErrors: RegisterFieldErrors = {};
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
                {t('auth.registerTitle')}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                {t('auth.registerSubtitle')}
              </Text>
            </View>

            {formError ? (
              <StatusBanner message={formError} tone="error" />
            ) : null}

            <View style={styles.roleSection}>
              <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>
                {t('auth.roleTitle')}
              </Text>
              <View style={styles.roleCardsRow}>
                {(
                  [
                    {
                      value: 'incoming' as const,
                      title: t('auth.roleIncoming'),
                      hint: t('auth.roleIncomingHint'),
                      Icon: Compass,
                      tint: theme.amberTint,
                      iconColor: theme.amber,
                      testID: 'register-role-incoming',
                    },
                    {
                      value: 'local_buddy' as const,
                      title: t('auth.roleLocalBuddy'),
                      hint: t('auth.roleLocalBuddyHint'),
                      Icon: GraduationCap,
                      tint: theme.sageTint,
                      iconColor: theme.sage,
                      testID: 'register-role-local-buddy',
                    },
                  ] as const
                ).map(({ value, title, hint, Icon, tint, iconColor, testID }) => {
                  const selected = role === value;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected, disabled: submitting }}
                      disabled={submitting}
                      onPress={() => setRole(value)}
                      testID={testID}
                      style={({ pressed }) => [
                        styles.roleCard,
                        elevation,
                        {
                          backgroundColor: selected
                            ? theme.primaryTint
                            : theme.surface,
                          borderColor: selected ? theme.primary : theme.border,
                          borderWidth: selected
                            ? borderWidth.focus
                            : borderWidth.hairline,
                          opacity: submitting ? 0.6 : pressed ? 0.9 : 1,
                        },
                      ]}
                    >
                      <View style={styles.roleCardTop}>
                        <View
                          style={[
                            styles.roleIconWrap,
                            { backgroundColor: tint },
                          ]}
                        >
                          <Icon
                            size={18}
                            strokeWidth={1.75}
                            color={iconColor}
                          />
                        </View>
                        {selected ? (
                          <View
                            style={[
                              styles.roleCheckBadge,
                              { backgroundColor: theme.primary },
                            ]}
                          >
                            <Check
                              size={12}
                              strokeWidth={2.5}
                              color={theme.onPrimary}
                            />
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.roleCardTitle,
                          { color: theme.textPrimary },
                        ]}
                      >
                        {title}
                      </Text>
                      <Text
                        style={[
                          styles.roleCardHint,
                          { color: theme.textMuted },
                        ]}
                      >
                        {hint}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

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
                testID="register-email-input"
              />

              <TextField
                label={t('auth.passwordLabel')}
                placeholder={t('auth.passwordPlaceholder')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                textContentType="newPassword"
                editable={!submitting}
                errorText={fieldErrors.password}
                testID="register-password-input"
              />
            </View>

            <View style={styles.consentsSection}>
              <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>
                {t('consents.title')}
              </Text>

              <CheckboxRow
                checked={privacyNoticeRead}
                onToggle={() => setPrivacyNoticeRead((prev) => !prev)}
                label={t('consents.informationNotice')}
                tagText={t('common.states.requiredTag')}
                required
                disabled={submitting}
                error={fieldErrors.privacyNotice}
                actionLabel={t('consents.readNoticeAction')}
                onActionPress={() => setLegalModalDoc('privacy')}
                testID="consent-privacy-notice"
              />

              <View style={styles.legalLinksRow}>
                <Text
                  accessibilityRole="link"
                  onPress={() => setLegalModalDoc('terms')}
                  style={[styles.legalLink, { color: theme.primary }]}
                  testID="register-terms-link"
                >
                  {t('consents.readTermsAction')}
                </Text>
              </View>

              <View
                style={[styles.divider, { backgroundColor: theme.border }]}
              />

              <CheckboxRow
                checked={explicitLocationMatching}
                onToggle={() => setExplicitLocationMatching((prev) => !prev)}
                label={t('consents.locationMatching')}
                tagText={t('common.states.optionalTag')}
                disabled={submitting}
                testID="consent-location"
              />

              <CheckboxRow
                checked={explicitCrossBorderTransfer}
                onToggle={() => setExplicitCrossBorderTransfer((prev) => !prev)}
                label={t('consents.crossBorderTransfer')}
                tagText={t('common.states.optionalTag')}
                disabled={submitting}
                testID="consent-cross-border"
              />

              <CheckboxRow
                checked={marketingOptIn}
                onToggle={() => setMarketingOptIn((prev) => !prev)}
                label={t('consents.marketing')}
                tagText={t('common.states.optionalTag')}
                disabled={submitting}
                testID="consent-marketing"
              />
            </View>

            <View style={styles.actions}>
              <PillButton
                label={t('auth.registerSubmit')}
                loadingLabel={t('auth.registerSubmitting')}
                loading={submitting}
                onPress={() => void handleSubmit()}
                testID="register-submit-button"
              />

              <PillButton
                label={`${t('auth.haveAccountPrompt')} ${t('auth.goToLogin')}`}
                variant="secondary"
                disabled={submitting}
                onPress={onGoToLogin}
                testID="register-go-login"
              />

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

      <LegalDocumentModal
        visible={legalModalDoc !== null}
        documentType={legalModalDoc ?? 'privacy'}
        onClose={() => setLegalModalDoc(null)}
        onAcknowledge={() => {
          setPrivacyNoticeRead(true);
          setLegalModalDoc(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[6],
    alignItems: 'center',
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
  roleSection: {
    gap: spacing[3],
  },
  sectionLabel: {
    ...typography.label,
    fontSize: 13,
    fontWeight: '600',
  },
  roleCardsRow: {
    flexDirection: 'row',
    gap: spacing[3],
  },
  roleCard: {
    flex: 1,
    borderRadius: radius.card,
    padding: spacing[4],
    gap: spacing[2],
  },
  roleCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[1],
  },
  roleIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleCheckBadge: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleCardTitle: {
    ...typography.h3,
    fontSize: 15,
    lineHeight: 20,
  },
  roleCardHint: {
    ...typography.caption,
    lineHeight: 17,
  },
  form: {
    gap: spacing[4],
  },
  consentsSection: {
    gap: spacing[1],
  },
  divider: {
    height: borderWidth.hairline,
    width: '100%',
    marginVertical: spacing[1],
  },
  legalLinksRow: {
    flexDirection: 'row',
    paddingLeft: 34,
  },
  legalLink: {
    ...typography.caption,
    fontWeight: '600',
  },
  actions: {
    gap: spacing[3],
    paddingBottom: spacing[4],
  },
});
