import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import {
  CURRENT_POLICY_VERSION,
  type ConsentsResponse,
  type NameDisplayMode,
  type OnboardingNameVisibility,
  type VerifiedUser,
} from '@erasmus/shared';
import { DeleteAccountModal } from '../components/profile/DeleteAccountModal';
import { LegalDocumentModal } from '../components/ui/LegalDocumentModal';
import { PillButton } from '../components/ui/PillButton';
import { SkeletonBlock } from '../components/ui/SkeletonBlock';
import { StatusBanner } from '../components/ui/StatusBanner';
import type { LegalDocumentType } from '../content/legal/legalDocuments';
import { useAppTranslation, type TranslationKey } from '../i18n';
import { apiClient } from '../lib/api';
import { ApiClientError } from '../lib/apiClient';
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

export interface PrivacySettingsScreenProps {
  readonly user: VerifiedUser;
  readonly onBack: () => void;
}

export function formatNamePrivacyPreview(
  firstName: string,
  lastName: string,
  visibility: OnboardingNameVisibility,
): string {
  const first = firstName.trim();
  const last = lastName.trim();
  switch (visibility) {
    case 'full':
      return `${first} ${last}`.trim();
    case 'first_only':
      return first;
    case 'initials': {
      const f = first.charAt(0).toUpperCase();
      const l = last.charAt(0).toUpperCase();
      return l ? `${f}. ${l}.` : `${f}.`;
    }
  }
}

function toVisibilityOption(mode: NameDisplayMode): OnboardingNameVisibility {
  switch (mode) {
    case 'full':
      return 'full';
    case 'first':
      return 'first_only';
    case 'initials':
      return 'initials';
  }
}

const DISPLAY_NAME_OPTIONS: readonly {
  readonly value: OnboardingNameVisibility;
  readonly titleKey: TranslationKey;
  readonly hintKey: TranslationKey;
}[] = [
  {
    value: 'full',
    titleKey: 'profile.nameVisibilityFull',
    hintKey: 'privacySettings.optionFullHint',
  },
  {
    value: 'first_only',
    titleKey: 'profile.nameVisibilityFirst',
    hintKey: 'privacySettings.optionFirstHint',
  },
  {
    value: 'initials',
    titleKey: 'profile.nameVisibilityInitials',
    hintKey: 'privacySettings.optionInitialsHint',
  },
];

export function PrivacySettingsScreen({
  user,
  onBack,
}: PrivacySettingsScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();
  const syncAuthState = useAuthStore((s) => s.syncAuthState);
  const deleteAccount = useAuthStore((s) => s.deleteAccount);

  const [selectedVisibility, setSelectedVisibility] =
    useState<OnboardingNameVisibility>(() =>
      toVisibilityOption(user.nameDisplayMode),
    );
  const [savingVisibility, setSavingVisibility] = useState(false);

  const [consents, setConsents] = useState<ConsentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingConsentKey, setUpdatingConsentKey] = useState<string | null>(
    null,
  );

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [noticeVisible, setNoticeVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocumentType | null>(null);

  const loadConsents = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiClient.getConsents();
      setConsents(data);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setErrorMessage(t('common.states.errorUnauthorized'));
      } else if (err instanceof ApiClientError && err.status === 403) {
        setErrorMessage(t('common.states.errorForbidden'));
      } else if (err instanceof ApiClientError && err.status === 0) {
        setErrorMessage(t('common.states.errorOffline'));
      } else {
        setErrorMessage(t('common.states.errorGeneric'));
      }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadConsents();
  }, [loadConsents]);

  const handleSelectDisplayName = async (next: OnboardingNameVisibility) => {
    if (savingVisibility || next === selectedVisibility) {
      return;
    }
    const previous = selectedVisibility;
    setSelectedVisibility(next);
    setSavingVisibility(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiClient.updateProfile({ name_visibility: next });
      await syncAuthState(res.authState, user.email);
      setSuccessMessage(t('privacySettings.displayNameSavedBanner'));
    } catch (err) {
      setSelectedVisibility(previous);
      if (err instanceof ApiClientError && err.status === 401) {
        setErrorMessage(t('common.states.errorUnauthorized'));
      } else if (err instanceof ApiClientError && err.status === 403) {
        setErrorMessage(t('common.states.errorForbidden'));
      } else if (err instanceof ApiClientError && err.status === 0) {
        setErrorMessage(t('common.states.errorOffline'));
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : t('common.states.errorGeneric'),
        );
      }
    } finally {
      setSavingVisibility(false);
    }
  };

  const handleToggleConsent = async (
    key:
      | 'explicit_location_matching'
      | 'explicit_cross_border_transfer'
      | 'marketing_opt_in',
    nextValue: boolean,
  ) => {
    if (!consents || updatingConsentKey !== null) {
      return;
    }

    const previous = consents;
    setConsents({ ...consents, [key]: nextValue });
    setUpdatingConsentKey(key);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const updated = await apiClient.updateConsents({
        policy_version: CURRENT_POLICY_VERSION,
        [key]: nextValue,
      });
      setConsents(updated);
      setSuccessMessage(t('privacySettings.consentSavedBanner'));
    } catch (err) {
      setConsents(previous);
      if (err instanceof ApiClientError && err.status === 401) {
        setErrorMessage(t('common.states.errorUnauthorized'));
      } else if (err instanceof ApiClientError && err.status === 403) {
        setErrorMessage(t('common.states.errorForbidden'));
      } else if (err instanceof ApiClientError && err.status === 0) {
        setErrorMessage(t('common.states.errorOffline'));
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : t('common.states.errorGeneric'),
        );
      }
    } finally {
      setUpdatingConsentKey(null);
    }
  };

  const livePreviewName = formatNamePrivacyPreview(
    user.firstName,
    user.lastName,
    selectedVisibility,
  );

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.frame}>
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.actions.back')}
              onPress={onBack}
              testID="privacy-settings-back-button"
              style={({ pressed }) => [
                styles.backBtn,
                {
                  backgroundColor: theme.surfaceAlt,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <ArrowLeft
                size={19}
                strokeWidth={1.75}
                color={theme.textPrimary}
              />
            </Pressable>
          </View>

          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.textPrimary }]}
            >
              {t('privacySettings.title')}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {t('privacySettings.subtitle')}
            </Text>
          </View>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <StatusBanner tone="error" message={errorMessage} />
              <PillButton
                label={t('common.actions.retry')}
                variant="secondary"
                onPress={() => void loadConsents()}
              />
            </View>
          ) : null}

          {successMessage ? (
            <StatusBanner tone="success" message={successMessage} />
          ) : null}

          {/* Display Name Privacy Control + Live Preview */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {t('privacySettings.displayNameSectionTitle')}
            </Text>
            <Text style={[styles.sectionBody, { color: theme.textMuted }]}>
              {t('privacySettings.displayNameSectionBody')}
            </Text>

            <View
              style={[
                styles.previewCard,
                elevation,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.previewKicker, { color: theme.textMuted }]}>
                {t('privacySettings.previewLabel')}
              </Text>
              <Text
                style={[styles.previewName, { color: theme.textPrimary }]}
                testID="display-name-live-preview"
              >
                {livePreviewName}
              </Text>
              <View style={styles.previewMetaRow}>
                <View
                  style={[
                    styles.verifiedPill,
                    { backgroundColor: theme.sageTint },
                  ]}
                >
                  <ShieldCheck size={13} strokeWidth={2} color={theme.sage} />
                  <Text
                    style={[styles.verifiedPillText, { color: theme.sage }]}
                  >
                    {t('privacySettings.previewUniversitySuffix')}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.previewUni, { color: theme.textMuted }]}
                >
                  {user.homeUniversityName}
                </Text>
              </View>
            </View>

            <View
              style={[styles.hairlineList, { borderTopColor: theme.border }]}
            >
              {DISPLAY_NAME_OPTIONS.map((option) => {
                const selected = selectedVisibility === option.value;
                const sample = formatNamePrivacyPreview(
                  user.firstName,
                  user.lastName,
                  option.value,
                );
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityLabel={`${t(option.titleKey)} · ${sample}`}
                    accessibilityState={{
                      selected,
                      disabled: savingVisibility,
                    }}
                    disabled={savingVisibility}
                    onPress={() => void handleSelectDisplayName(option.value)}
                    testID={`name-visibility-${option.value}`}
                    style={({ pressed }) => [
                      styles.radioRow,
                      {
                        borderBottomColor: theme.border,
                        backgroundColor: pressed
                          ? theme.surfaceAlt
                          : 'transparent',
                        opacity: savingVisibility ? 0.65 : 1,
                      },
                    ]}
                  >
                    <View style={styles.radioTextWrap}>
                      <Text
                        style={[
                          styles.radioTitle,
                          { color: theme.textPrimary },
                        ]}
                      >
                        {`${t(option.titleKey)} · ${sample}`}
                      </Text>
                      <Text
                        style={[styles.radioHint, { color: theme.textMuted }]}
                      >
                        {t(option.hintKey)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.radioDot,
                        {
                          borderColor: selected ? theme.primary : theme.border,
                          backgroundColor: selected
                            ? theme.primary
                            : 'transparent',
                        },
                      ]}
                    >
                      {selected ? (
                        <Check
                          size={13}
                          strokeWidth={2.5}
                          color={theme.onPrimary}
                        />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* KVKK / GDPR Consent Management */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {t('privacySettings.consentsSectionTitle')}
            </Text>
            <Text style={[styles.sectionBody, { color: theme.textMuted }]}>
              {t('privacySettings.consentsSectionBody')}
            </Text>

            {loading ? (
              <View
                accessibilityLabel={t('privacySettings.loadingLabel')}
                style={styles.skeletonWrap}
              >
                <SkeletonBlock widthPercent="100%" height={60} rounded="input" />
                <SkeletonBlock widthPercent="100%" height={60} rounded="input" />
                <SkeletonBlock widthPercent="100%" height={60} rounded="input" />
              </View>
            ) : consents ? (
              <View
                style={[styles.hairlineList, { borderTopColor: theme.border }]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('privacySettings.viewNoticeAction')}
                  onPress={() => setNoticeVisible(true)}
                  testID="privacy-view-notice-row"
                  style={({ pressed }) => [
                    styles.toggleRow,
                    {
                      borderBottomColor: theme.border,
                      backgroundColor: pressed
                        ? theme.surfaceAlt
                        : 'transparent',
                    },
                  ]}
                >
                  <View style={styles.toggleMeta}>
                    <Text
                      style={[styles.rowTitle, { color: theme.textPrimary }]}
                    >
                      {t('privacySettings.privacyNoticeRowTitle')}
                    </Text>
                    <Text style={[styles.rowHint, { color: theme.textMuted }]}>
                      {t('privacySettings.privacyNoticeAcknowledged', {
                        version: consents.policy_version,
                      })}
                    </Text>
                  </View>
                  <ChevronRight
                    size={18}
                    strokeWidth={1.75}
                    color={theme.textMuted}
                  />
                </Pressable>

                <View
                  style={[
                    styles.toggleRow,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <View style={styles.toggleMeta}>
                    <Text
                      style={[styles.rowTitle, { color: theme.textPrimary }]}
                    >
                      {t('privacySettings.locationMatchingTitle')}
                    </Text>
                    <Text style={[styles.rowHint, { color: theme.textMuted }]}>
                      {t('privacySettings.locationMatchingBody')}
                    </Text>
                  </View>
                  <Switch
                    value={consents.explicit_location_matching}
                    disabled={updatingConsentKey !== null}
                    onValueChange={(value) =>
                      void handleToggleConsent(
                        'explicit_location_matching',
                        value,
                      )
                    }
                    trackColor={{
                      false: theme.border,
                      true: theme.primary,
                    }}
                    thumbColor="#FFFFFF"
                    accessibilityLabel={t(
                      'privacySettings.locationMatchingTitle',
                    )}
                    testID="consent-toggle-location"
                  />
                </View>

                <View
                  style={[
                    styles.toggleRow,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <View style={styles.toggleMeta}>
                    <Text
                      style={[styles.rowTitle, { color: theme.textPrimary }]}
                    >
                      {t('privacySettings.crossBorderTitle')}
                    </Text>
                    <Text style={[styles.rowHint, { color: theme.textMuted }]}>
                      {t('privacySettings.crossBorderBody')}
                    </Text>
                  </View>
                  <Switch
                    value={consents.explicit_cross_border_transfer}
                    disabled={updatingConsentKey !== null}
                    onValueChange={(value) =>
                      void handleToggleConsent(
                        'explicit_cross_border_transfer',
                        value,
                      )
                    }
                    trackColor={{
                      false: theme.border,
                      true: theme.primary,
                    }}
                    thumbColor="#FFFFFF"
                    accessibilityLabel={t('privacySettings.crossBorderTitle')}
                    testID="consent-toggle-cross-border"
                  />
                </View>

                <View
                  style={[
                    styles.toggleRow,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <View style={styles.toggleMeta}>
                    <Text
                      style={[styles.rowTitle, { color: theme.textPrimary }]}
                    >
                      {t('privacySettings.marketingTitle')}
                    </Text>
                    <Text style={[styles.rowHint, { color: theme.textMuted }]}>
                      {t('privacySettings.marketingBody')}
                    </Text>
                  </View>
                  <Switch
                    value={consents.marketing_opt_in}
                    disabled={updatingConsentKey !== null}
                    onValueChange={(value) =>
                      void handleToggleConsent('marketing_opt_in', value)
                    }
                    trackColor={{
                      false: theme.border,
                      true: theme.primary,
                    }}
                    thumbColor="#FFFFFF"
                    accessibilityLabel={t('privacySettings.marketingTitle')}
                    testID="consent-toggle-marketing"
                  />
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => setLegalDoc('terms')}
                  testID="privacy-settings-terms-row"
                  style={({ pressed }) => [
                    styles.toggleRow,
                    {
                      borderBottomColor: theme.border,
                      backgroundColor: pressed ? theme.surfaceAlt : 'transparent',
                    },
                  ]}
                >
                  <View style={styles.toggleMeta}>
                    <Text
                      style={[styles.rowTitle, { color: theme.textPrimary }]}
                    >
                      {t('legal.termsOfServiceTitle')}
                    </Text>
                  </View>
                  <ChevronRight
                    size={18}
                    strokeWidth={1.75}
                    color={theme.textMuted}
                  />
                </Pressable>
              </View>
            ) : null}
          </View>

          {/* Permanent Account Deletion */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {t('privacySettings.accountSectionTitle')}
            </Text>
            <View
              style={[styles.hairlineList, { borderTopColor: theme.border }]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('privacySettings.deleteRowTitle')}
                onPress={() => setDeleteModalVisible(true)}
                testID="open-delete-account-modal-button"
                style={({ pressed }) => [
                  styles.deleteRow,
                  {
                    borderBottomColor: theme.border,
                    backgroundColor: pressed ? theme.surfaceAlt : 'transparent',
                  },
                ]}
              >
                <View
                  style={[
                    styles.deleteIconWrap,
                    { backgroundColor: theme.coralTint },
                  ]}
                >
                  <Trash2 size={18} strokeWidth={1.75} color={theme.coral} />
                </View>
                <View style={styles.toggleMeta}>
                  <Text style={[styles.rowTitle, { color: theme.coral }]}>
                    {t('privacySettings.deleteRowTitle')}
                  </Text>
                  <Text style={[styles.rowHint, { color: theme.textMuted }]}>
                    {t('privacySettings.deleteRowHint')}
                  </Text>
                </View>
                <ChevronRight
                  size={18}
                  strokeWidth={1.75}
                  color={theme.coral}
                />
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>

      <LegalDocumentModal
        visible={noticeVisible || legalDoc !== null}
        documentType={legalDoc ?? 'privacy'}
        onClose={() => {
          setNoticeVisible(false);
          setLegalDoc(null);
        }}
      />

      <DeleteAccountModal
        visible={deleteModalVisible}
        onClose={() => setDeleteModalVisible(false)}
        onConfirmDelete={deleteAccount}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing[6],
    paddingTop: spacing[4],
    paddingBottom: spacing[8],
    alignItems: 'center',
  },
  frame: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    gap: spacing[6],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    gap: spacing[1],
  },
  title: {
    ...typography.display,
    fontSize: 28,
    lineHeight: 34,
  },
  subtitle: {
    ...typography.body,
  },
  errorBox: {
    gap: spacing[3],
  },
  sectionBlock: {
    gap: spacing[3],
  },
  sectionTitle: {
    ...typography.h3,
  },
  sectionBody: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  previewCard: {
    borderWidth: borderWidth.hairline,
    borderRadius: radius.card,
    padding: spacing[4],
    gap: spacing[2],
  },
  previewKicker: {
    ...typography.caption,
    fontWeight: '600',
  },
  previewName: {
    ...typography.h2,
    fontSize: 20,
  },
  previewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    flexWrap: 'wrap',
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 4,
  },
  verifiedPillText: {
    ...typography.caption,
    fontWeight: '600',
  },
  previewUni: {
    ...typography.caption,
    flexShrink: 1,
  },
  hairlineList: {
    borderTopWidth: borderWidth.hairline,
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
    paddingVertical: spacing[4],
    borderBottomWidth: borderWidth.hairline,
  },
  radioTextWrap: {
    flex: 1,
    gap: 2,
  },
  radioTitle: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  radioHint: {
    ...typography.caption,
  },
  radioDot: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeletonWrap: {
    gap: spacing[3],
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
    paddingVertical: spacing[4],
    borderBottomWidth: borderWidth.hairline,
  },
  toggleMeta: {
    flex: 1,
    gap: 3,
  },
  rowTitle: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  rowHint: {
    ...typography.caption,
    lineHeight: 18,
  },
  deleteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[4],
    borderBottomWidth: borderWidth.hairline,
  },
  deleteIconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
