import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ShieldCheck } from 'lucide-react-native';
import { z } from 'zod';
import {
  UuidSchema,
  type StudidVerificationState,
  type VerificationClientPlatform,
} from '@erasmus/shared';
import { OnboardingProgress } from '../components/ui/OnboardingProgress';
import { PillButton } from '../components/ui/PillButton';
import { PrivacyBlurOverlay } from '../components/ui/PrivacyBlurOverlay';
import { SkeletonBlock } from '../components/ui/SkeletonBlock';
import { StatusBanner } from '../components/ui/StatusBanner';
import { useAppTranslation } from '../i18n';
import { apiClient, ApiClientError } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import {
  borderWidth,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';

const POLL_INTERVAL_MS = 3500;

const DeepLinkReturnSchema = z.object({
  verificationId: UuidSchema.optional(),
});

function detectClientPlatform(): VerificationClientPlatform {
  if (Platform.OS === 'ios') {
    return 'ios';
  }
  if (Platform.OS === 'android') {
    return 'android';
  }
  return 'web';
}

function parseDeepLinkVerificationId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const candidate = parsed.searchParams.get('verificationId') ?? undefined;
    const validated = DeepLinkReturnSchema.safeParse({
      verificationId: candidate,
    });
    return validated.success ? (validated.data.verificationId ?? null) : null;
  } catch {
    return null;
  }
}

export interface StudidVerifyScreenProps {
  readonly email: string;
  readonly onChangeRole: () => void;
}

export function StudidVerifyScreen({
  email,
  onChangeRole,
}: StudidVerifyScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();
  const routeParams = useLocalSearchParams();
  const syncAuthState = useAuthStore((s) => s.syncAuthState);
  const logout = useAuthStore((s) => s.logout);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [startingSession, setStartingSession] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [authorizationUrl, setAuthorizationUrl] = useState<string | null>(null);
  const [verificationStatus, setVerificationStatus] =
    useState<StudidVerificationState>('idle');
  const [detectedUniversity, setDetectedUniversity] = useState<string | null>(
    null,
  );
  const [detectedCity, setDetectedCity] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const activeVerificationIdRef = useRef<string | null>(null);
  activeVerificationIdRef.current = verificationId;

  const mapRejectionError = useCallback(
    (state: StudidVerificationState): string | null => {
      switch (state) {
        case 'rejected_not_student':
          return t('studidVerify.rejectedNotStudentError');
        case 'rejected_test_session':
          return t('studidVerify.rejectedTestSessionError');
        case 'rejected_duplicate_subject':
          return t('studidVerify.rejectedDuplicateSubjectError');
        case 'expired':
          return t('studidVerify.sessionExpiredError');
        case 'failed':
          return t('studidVerify.serviceUnavailableError');
        case 'idle':
        case 'pending':
        case 'verified':
          return null;
      }
    },
    [t],
  );

  const refreshVerificationStatus = useCallback(
    async (explicitId?: string, showSpinner = false) => {
      if (showSpinner) {
        setCheckingStatus(true);
      }
      try {
        const targetId =
          explicitId ?? activeVerificationIdRef.current ?? undefined;
        const status = await apiClient.getStudidStatus(targetId);

        setVerificationId(status.verificationId);
        setVerificationStatus(status.verificationStatus);
        setDetectedUniversity(status.university_name);
        setDetectedCity(status.city);
        setCooldownSeconds(status.resendCooldownSeconds);

        const rejectionMsg = mapRejectionError(status.verificationStatus);
        if (rejectionMsg !== null) {
          setErrorBanner(rejectionMsg);
          setAuthorizationUrl(null);
        } else if (status.verificationStatus === 'verified') {
          setErrorBanner(null);
        }

        if (
          status.is_student_verified &&
          status.authState !== undefined &&
          status.authState.status !== 'pending_edu_verification'
        ) {
          await syncAuthState(status.authState, email);
        }
      } catch (error) {
        if (showSpinner) {
          if (error instanceof ApiClientError) {
            if (error.status === 0) {
              setErrorBanner(t('common.states.errorOffline'));
            } else if (error.code === 'RATE_LIMITED' || error.status === 429) {
              setErrorBanner(t('studidVerify.rateLimitedError'));
            } else {
              setErrorBanner(error.message);
            }
          } else {
            setErrorBanner(t('studidVerify.serviceUnavailableError'));
          }
        }
      } finally {
        if (showSpinner) {
          setCheckingStatus(false);
        }
      }
    },
    [email, mapRejectionError, syncAuthState, t],
  );

  useEffect(() => {
    const rawParam = Array.isArray(routeParams.verificationId)
      ? routeParams.verificationId[0]
      : routeParams.verificationId;
    const validatedParam = UuidSchema.safeParse(rawParam);
    const initialId = validatedParam.success ? validatedParam.data : undefined;

    void refreshVerificationStatus(initialId, false).finally(() => {
      setLoadingInitial(false);
    });
  }, [refreshVerificationStatus, routeParams.verificationId]);

  useEffect(() => {
    if (verificationStatus !== 'pending' || verificationId === null) {
      return;
    }

    const interval = setInterval(() => {
      void refreshVerificationStatus(verificationId, false);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [refreshVerificationStatus, verificationId, verificationStatus]);

  useEffect(() => {
    const urlSub = Linking.addEventListener('url', (event) => {
      const returnedId = parseDeepLinkVerificationId(event.url);
      void refreshVerificationStatus(returnedId ?? undefined, true);
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && activeVerificationIdRef.current !== null) {
        void refreshVerificationStatus(
          activeVerificationIdRef.current,
          false,
        );
      }
    });

    return () => {
      urlSub.remove();
      appStateSub.remove();
    };
  }, [refreshVerificationStatus]);

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const openStudidUrl = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      setErrorBanner(t('studidVerify.browserOpenError'));
    }
  };

  const handleStartVerification = async () => {
    setErrorBanner(null);
    setStartingSession(true);

    try {
      const started = await apiClient.startStudidVerification({
        platform: detectClientPlatform(),
      });
      setVerificationId(started.verificationId);
      setAuthorizationUrl(started.authorizationUrl);
      setVerificationStatus('pending');
      setCooldownSeconds(started.resendCooldownSeconds);

      await openStudidUrl(started.authorizationUrl);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 0) {
          setErrorBanner(t('common.states.errorOffline'));
        } else if (error.code === 'RATE_LIMITED' || error.status === 429) {
          setErrorBanner(t('studidVerify.rateLimitedError'));
        } else if (error.status >= 500) {
          setErrorBanner(t('studidVerify.serviceUnavailableError'));
        } else {
          setErrorBanner(error.message);
        }
      } else {
        setErrorBanner(t('studidVerify.serviceUnavailableError'));
      }
    } finally {
      setStartingSession(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
    }
  };

  const statusBadgeText =
    verificationStatus === 'verified'
      ? t('studidVerify.statusVerified')
      : verificationStatus === 'pending'
        ? t('studidVerify.statusPending')
        : verificationStatus === 'idle'
          ? t('studidVerify.statusIdle')
          : t('studidVerify.statusRejected');

  const statusBadgeColor =
    verificationStatus === 'verified'
      ? theme.sage
      : verificationStatus === 'pending'
        ? theme.amber
        : verificationStatus === 'idle'
          ? theme.textMuted
          : theme.coral;

  const statusBadgeBg =
    verificationStatus === 'verified'
      ? theme.sageTint
      : verificationStatus === 'pending'
        ? theme.amberTint
        : verificationStatus === 'idle'
          ? theme.surfaceAlt
          : theme.coralTint;

  const startButtonLabel =
    cooldownSeconds > 0
      ? t('studidVerify.restartCooldown', {
          seconds: String(cooldownSeconds).padStart(2, '0'),
        })
      : verificationStatus === 'idle'
        ? t('studidVerify.startAction')
        : t('studidVerify.restartAction');

  const formattedUniversity =
    detectedUniversity !== null
      ? detectedCity !== null
        ? `${detectedUniversity} · ${detectedCity}`
        : detectedUniversity
      : t('studidVerify.detectedUniversityPending');

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.frame}>
          <OnboardingProgress currentStep={2} totalSteps={4} />

          <View style={styles.headerBlock}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.textPrimary }]}
            >
              {t('studidVerify.title')}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {t('studidVerify.subtitle')}
            </Text>
          </View>

          {errorBanner !== null ? (
            <StatusBanner
              message={errorBanner}
              tone="warning"
              testID="studid-error-banner"
            />
          ) : null}

          {loadingInitial ? (
            <View style={styles.skeletonGroup}>
              <SkeletonBlock height={20} widthPercent="48%" />
              <SkeletonBlock height={20} widthPercent="82%" />
              <SkeletonBlock height={20} widthPercent="68%" />
            </View>
          ) : (
            <View style={styles.rowsBlock}>
              <View style={[styles.row, { borderBottomColor: theme.border }]}>
                <Text style={[styles.rowLabel, { color: theme.textMuted }]}>
                  {t('studidVerify.statusLabel')}
                </Text>
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: statusBadgeBg },
                  ]}
                >
                  <Text
                    style={[styles.statusPillText, { color: statusBadgeColor }]}
                  >
                    {statusBadgeText}
                  </Text>
                </View>
              </View>

              <View style={[styles.row, { borderBottomColor: theme.border }]}>
                <Text style={[styles.rowLabel, { color: theme.textMuted }]}>
                  {t('studidVerify.emailLabel')}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.rowValue, { color: theme.textPrimary }]}
                >
                  {email}
                </Text>
              </View>

              <View style={[styles.row, { borderBottomColor: theme.border }]}>
                <Text style={[styles.rowLabel, { color: theme.textMuted }]}>
                  {t('studidVerify.detectedUniversityLabel')}
                </Text>
                <Text
                  numberOfLines={2}
                  style={[
                    styles.rowValue,
                    {
                      color:
                        detectedUniversity !== null
                          ? theme.textPrimary
                          : theme.textMuted,
                    },
                  ]}
                >
                  {formattedUniversity}
                </Text>
              </View>
            </View>
          )}

          <View style={styles.actions}>
            {verificationStatus === 'pending' ? (
              <>
                {authorizationUrl !== null ? (
                  <PillButton
                    label={t('studidVerify.reopenLinkAction')}
                    onPress={() => {
                      void openStudidUrl(authorizationUrl);
                    }}
                    testID="studid-reopen-button"
                  />
                ) : null}

                <PillButton
                  label={t('studidVerify.checkStatusAction')}
                  loading={checkingStatus}
                  loadingLabel={t('studidVerify.checkingStatusAction')}
                  onPress={() => {
                    void refreshVerificationStatus(
                      verificationId ?? undefined,
                      true,
                    );
                  }}
                  testID="studid-check-status-button"
                  variant={authorizationUrl !== null ? 'secondary' : 'primary'}
                />

                <Text style={[styles.pollingHint, { color: theme.textMuted }]}>
                  {t('studidVerify.pollingHint')}
                </Text>
              </>
            ) : null}

            <PillButton
              disabled={
                loadingInitial ||
                startingSession ||
                cooldownSeconds > 0 ||
                verificationStatus === 'verified'
              }
              label={startButtonLabel}
              loading={startingSession}
              loadingLabel={t('studidVerify.startingAction')}
              onPress={() => {
                void handleStartVerification();
              }}
              testID="studid-start-button"
              variant={verificationStatus === 'pending' ? 'secondary' : 'primary'}
            />

            <PillButton
              disabled={startingSession || signingOut}
              label={t('studidVerify.changeRoleAction')}
              onPress={onChangeRole}
              variant="ghost"
            />

            <PillButton
              disabled={startingSession || signingOut}
              label={t('common.actions.signOut')}
              loading={signingOut}
              onPress={() => {
                void handleSignOut();
              }}
              variant="ghost"
            />
          </View>

          <View style={styles.attribution}>
            <ShieldCheck size={16} strokeWidth={1.75} color={theme.sage} />
            <Text style={[styles.attributionText, { color: theme.textMuted }]}>
              {t('studidVerify.attributionFooter')}
            </Text>
          </View>
        </View>
      </ScrollView>

      <PrivacyBlurOverlay />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[6],
    alignItems: 'center',
  },
  frame: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    gap: spacing[6],
  },
  headerBlock: {
    gap: spacing[2],
  },
  title: {
    ...typography.display,
    fontSize: 28,
    lineHeight: 34,
  },
  subtitle: {
    ...typography.body,
  },
  skeletonGroup: {
    gap: spacing[3],
  },
  rowsBlock: {
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[4],
    paddingVertical: spacing[4],
    borderBottomWidth: borderWidth.hairline,
  },
  rowLabel: {
    ...typography.bodySmall,
  },
  rowValue: {
    ...typography.bodySmall,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  statusPill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 4,
  },
  statusPillText: {
    ...typography.caption,
    fontWeight: '600',
  },
  actions: {
    gap: spacing[3],
  },
  pollingHint: {
    ...typography.bodySmall,
    textAlign: 'center',
  },
  attribution: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingTop: spacing[2],
  },
  attributionText: {
    ...typography.caption,
    fontWeight: '500',
  },
});
