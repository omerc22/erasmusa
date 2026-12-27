import { useEffect, useState } from 'react';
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
import * as DocumentPicker from 'expo-document-picker';
import { Check, Upload } from 'lucide-react-native';
import {
  MAX_LEARNING_AGREEMENT_BYTES,
  searchUniversities,
  type LaCandidateInstitution,
  type UniversitySearchItem,
} from '@erasmus/shared';
import { OnboardingProgress } from '../components/ui/OnboardingProgress';
import { PillButton } from '../components/ui/PillButton';
import { StatusBanner } from '../components/ui/StatusBanner';
import { TextField } from '../components/ui/TextField';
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

interface SelectedHostUniversity {
  readonly universityId: string | null;
  readonly name: string;
  readonly city: string | null;
}

export interface LearningAgreementScreenProps {
  readonly userEmail: string;
  readonly onCompleted: () => void;
}

export function LearningAgreementScreen({
  userEmail,
  onCompleted,
}: LearningAgreementScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();
  const syncAuthState = useAuthStore((s) => s.syncAuthState);

  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const [candidates, setCandidates] = useState<
    readonly LaCandidateInstitution[]
  >([]);
  const [hasValidUpload, setHasValidUpload] = useState(false);
  const [masterTestUnlocked, setMasterTestUnlocked] = useState(false);
  const [customHostCity, setCustomHostCity] = useState('');
  const [customHostUniversity, setCustomHostUniversity] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filteredUniversities, setFilteredUniversities] = useState<
    readonly UniversitySearchItem[]
  >([]);
  const [selectedHost, setSelectedHost] =
    useState<SelectedHostUniversity | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void apiClient
        .searchUniversities(searchQuery, 10)
        .then((res) => {
          if (!cancelled) {
            setFilteredUniversities(res.items);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setFilteredUniversities(
              searchUniversities(searchQuery, 10).map((u) => ({
                id: u.id,
                name: u.name,
                erasmus_code: u.erasmus_code,
                city: u.city,
                country: u.country,
                domain: u.domain,
              })),
            );
          }
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const handlePickAndUploadPdf = async () => {
    setErrorBanner(null);
    setFallbackNotice(null);

    const pickerResult = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      multiple: false,
      copyToCacheDirectory: true,
    });

    if (pickerResult.canceled) {
      return;
    }

    const asset = pickerResult.assets[0];
    if (asset === undefined) {
      return;
    }

    const mimeType = asset.mimeType ?? '';
    const isPdf =
      mimeType === 'application/pdf' ||
      asset.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setErrorBanner(t('learningAgreement.invalidMimeError'));
      return;
    }

    if (
      typeof asset.size === 'number' &&
      asset.size > MAX_LEARNING_AGREEMENT_BYTES
    ) {
      setErrorBanner(t('learningAgreement.fileTooLargeError'));
      return;
    }

    setUploadingPdf(true);
    try {
      const extraction = await apiClient.uploadLearningAgreementPdf({
        uri: asset.uri,
        name: asset.name,
        mimeType: 'application/pdf',
      });

      setHasValidUpload(true);
      setCandidates(extraction.candidates);

      if (
        extraction.isMasterTestBypass &&
        extraction.allowAnyCityAndUniversity
      ) {
        setMasterTestUnlocked(true);
        setFallbackNotice(t('learningAgreement.masterTestUnlockedBanner'));
      } else {
        setMasterTestUnlocked(false);
        if (extraction.parsedSuccessfully && extraction.candidates[0]) {
          const first = extraction.candidates[0];
          setSelectedHost({
            universityId: first.universityId,
            name: first.name,
            city: first.city,
          });
        } else {
          setFallbackNotice(
            extraction.fallbackReason ??
              t('learningAgreement.parseFallbackBanner'),
          );
        }
      }
    } catch (error) {
      setCandidates([]);
      setMasterTestUnlocked(false);
      if (error instanceof ApiClientError) {
        setHasValidUpload(false);
        setErrorBanner(
          error.status === 0
            ? t('common.states.errorOffline')
            : error.message,
        );
      } else {
        setHasValidUpload(false);
        setErrorBanner(t('common.states.errorGeneric'));
      }
    } finally {
      setUploadingPdf(false);
    }
  };

  const resolvedHost: SelectedHostUniversity | null = (() => {
    if (masterTestUnlocked) {
      const customUni = customHostUniversity.trim();
      const customCity = customHostCity.trim();
      if (customUni.length >= 2 && customCity.length >= 2) {
        return {
          universityId: null,
          name: customUni,
          city: customCity,
        };
      }
    }
    return selectedHost;
  })();

  const handleConfirmSelection = async () => {
    setErrorBanner(null);
    if (!hasValidUpload) {
      setErrorBanner(t('learningAgreement.uploadRequiredError'));
      return;
    }
    if (resolvedHost === null) {
      setErrorBanner(t('learningAgreement.selectUniversityError'));
      return;
    }

    setConfirming(true);
    try {
      const response = await apiClient.confirmLearningAgreement({
        action: 'confirm',
        hostUniversityId: resolvedHost.universityId,
        hostUniversityName: resolvedHost.name,
        hostCity: resolvedHost.city,
      });
      await syncAuthState(response.authState, userEmail);
      onCompleted();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorBanner(
          error.status === 0
            ? t('common.states.errorOffline')
            : error.message,
        );
      } else {
        setErrorBanner(t('common.states.errorGeneric'));
      }
    } finally {
      setConfirming(false);
    }
  };

  const busy = uploadingPdf || confirming;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.frame}>
          <OnboardingProgress currentStep={3} totalSteps={4} />

          <View style={styles.headerBlock}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.textPrimary }]}
            >
              {t('learningAgreement.title')}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {t('learningAgreement.subtitle')}
            </Text>
          </View>

          {errorBanner !== null ? (
            <StatusBanner
              message={errorBanner}
              tone="error"
              testID="la-error-banner"
            />
          ) : null}

          {fallbackNotice !== null ? (
            <StatusBanner
              message={fallbackNotice}
              tone={masterTestUnlocked ? 'success' : 'info'}
              testID="la-fallback-banner"
            />
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('learningAgreement.uploadAction')}
            disabled={busy}
            onPress={() => {
              void handlePickAndUploadPdf();
            }}
            testID="la-upload-button"
            style={({ pressed }) => [
              styles.uploadZone,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: hasValidUpload ? theme.sage : theme.border,
                opacity: busy ? 0.6 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.uploadIconWrap,
                {
                  backgroundColor: hasValidUpload
                    ? theme.sageTint
                    : theme.surface,
                },
              ]}
            >
              {hasValidUpload ? (
                <Check size={22} strokeWidth={2} color={theme.sage} />
              ) : (
                <Upload size={22} strokeWidth={1.75} color={theme.primary} />
              )}
            </View>
            <Text style={[styles.uploadTitle, { color: theme.textPrimary }]}>
              {uploadingPdf
                ? t('learningAgreement.uploadingAction')
                : hasValidUpload
                  ? t('learningAgreement.uploadedReplaceTitle')
                  : t('learningAgreement.uploadTitle')}
            </Text>
            <Text style={[styles.uploadHint, { color: theme.textMuted }]}>
              {t('learningAgreement.uploadHint')}
            </Text>
          </Pressable>

          {masterTestUnlocked ? (
            <View style={styles.section} testID="la-master-test-section">
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {t('learningAgreement.customSelectionTitle')}
              </Text>
              <Text style={[styles.hint, { color: theme.textMuted }]}>
                {t('learningAgreement.customSelectionHint')}
              </Text>
              <TextField
                autoCapitalize="words"
                editable={!busy}
                label={t('learningAgreement.customHostCityLabel')}
                onChangeText={setCustomHostCity}
                placeholder={t('learningAgreement.customHostCityPlaceholder')}
                testID="la-custom-city-input"
                value={customHostCity}
              />
              <TextField
                autoCapitalize="words"
                editable={!busy}
                label={t('learningAgreement.customHostUniversityLabel')}
                onChangeText={setCustomHostUniversity}
                placeholder={t(
                  'learningAgreement.customHostUniversityPlaceholder',
                )}
                testID="la-custom-university-input"
                value={customHostUniversity}
              />
            </View>
          ) : null}

          {hasValidUpload && !masterTestUnlocked ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {t('learningAgreement.candidatesTitle')}
              </Text>
              {candidates.length === 0 ? (
                <Text style={[styles.hint, { color: theme.textMuted }]}>
                  {t('learningAgreement.candidatesEmpty')}
                </Text>
              ) : (
                <View style={styles.list}>
                  {candidates.map((candidate) => {
                    const isSelected =
                      selectedHost?.name.toLowerCase() ===
                      candidate.name.toLowerCase();
                    const confidenceLabel =
                      candidate.confidence === 'high'
                        ? t('learningAgreement.confidenceHigh')
                        : candidate.confidence === 'medium'
                          ? t('learningAgreement.confidenceMedium')
                          : t('learningAgreement.confidenceLow');

                    return (
                      <Pressable
                        key={`${candidate.universityId ?? candidate.name}`}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                        disabled={busy}
                        onPress={() =>
                          setSelectedHost({
                            universityId: candidate.universityId,
                            name: candidate.name,
                            city: candidate.city,
                          })
                        }
                        style={[
                          styles.optionRow,
                          {
                            borderBottomColor: theme.border,
                            backgroundColor: isSelected
                              ? theme.primaryTint
                              : 'transparent',
                          },
                        ]}
                      >
                        <View style={styles.optionText}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.optionName,
                              { color: theme.textPrimary },
                            ]}
                          >
                            {candidate.name}
                          </Text>
                          <Text
                            style={[
                              styles.optionMeta,
                              { color: theme.textMuted },
                            ]}
                          >
                            {candidate.city
                              ? `${candidate.city} · ${confidenceLabel}`
                              : confidenceLabel}
                          </Text>
                        </View>
                        {isSelected ? (
                          <Check
                            size={18}
                            strokeWidth={2}
                            color={theme.primary}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ) : null}

          {hasValidUpload ? (
            <View style={styles.section}>
              <TextField
                autoCapitalize="words"
                editable={!busy}
                label={t('learningAgreement.manualSearchLabel')}
                onChangeText={setSearchQuery}
                placeholder={t('learningAgreement.manualSearchPlaceholder')}
                testID="la-manual-search-input"
                value={searchQuery}
              />

              {filteredUniversities.length === 0 ? (
                <Text style={[styles.hint, { color: theme.textMuted }]}>
                  {t('learningAgreement.noMatchesSearch')}
                </Text>
              ) : (
                <View style={styles.list}>
                  {filteredUniversities.map((uni) => {
                    const isSelected =
                      selectedHost?.universityId === uni.id &&
                      customHostUniversity.trim().length === 0;
                    return (
                      <Pressable
                        key={uni.id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                        disabled={busy}
                        onPress={() => {
                          setCustomHostCity('');
                          setCustomHostUniversity('');
                          setSelectedHost({
                            universityId: uni.id,
                            name: uni.name,
                            city: uni.city,
                          });
                        }}
                        style={[
                          styles.optionRow,
                          {
                            borderBottomColor: theme.border,
                            backgroundColor: isSelected
                              ? theme.primaryTint
                              : 'transparent',
                          },
                        ]}
                      >
                        <View style={styles.optionText}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.optionName,
                              { color: theme.textPrimary },
                            ]}
                          >
                            {uni.name}
                          </Text>
                          <Text
                            style={[
                              styles.optionMeta,
                              { color: theme.textMuted },
                            ]}
                          >
                            {`${uni.city} · ${uni.country}`}
                          </Text>
                        </View>
                        {isSelected ? (
                          <Check
                            size={18}
                            strokeWidth={2}
                            color={theme.primary}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ) : null}

          <View style={styles.actions}>
            {resolvedHost !== null ? (
              <Text style={[styles.selectedSummary, { color: theme.textMuted }]}>
                {resolvedHost.city
                  ? `${t('learningAgreement.selectedHostLabel')}: ${resolvedHost.name} · ${resolvedHost.city}`
                  : `${t('learningAgreement.selectedHostLabel')}: ${resolvedHost.name}`}
              </Text>
            ) : null}

            <PillButton
              disabled={busy || !hasValidUpload || resolvedHost === null}
              label={t('learningAgreement.confirmAction')}
              loading={confirming}
              loadingLabel={t('learningAgreement.confirmingAction')}
              onPress={() => {
                void handleConfirmSelection();
              }}
              testID="la-confirm-button"
            />

            <Text style={[styles.privacyText, { color: theme.textMuted }]}>
              {t('learningAgreement.privacyNote')}
            </Text>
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
  uploadZone: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.card,
    paddingVertical: spacing[6],
    paddingHorizontal: spacing[5],
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
  },
  uploadIconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[1],
  },
  uploadTitle: {
    ...typography.h3,
    textAlign: 'center',
  },
  uploadHint: {
    ...typography.bodySmall,
    textAlign: 'center',
  },
  section: {
    gap: spacing[3],
  },
  sectionTitle: {
    ...typography.h3,
  },
  hint: {
    ...typography.bodySmall,
  },
  list: {
    width: '100%',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[2],
    borderBottomWidth: borderWidth.hairline,
    borderRadius: radius.input,
  },
  optionText: {
    flex: 1,
    gap: 2,
  },
  optionName: {
    ...typography.bodyMedium,
    fontWeight: '600',
  },
  optionMeta: {
    ...typography.caption,
  },
  actions: {
    gap: spacing[3],
    paddingBottom: spacing[4],
  },
  selectedSummary: {
    ...typography.bodySmall,
    textAlign: 'center',
    fontWeight: '500',
  },
  privacyText: {
    ...typography.caption,
    textAlign: 'center',
  },
});
