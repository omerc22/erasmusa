import { useCallback, useEffect, useState } from 'react';
import {
  Image,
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
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, Camera } from 'lucide-react-native';
import {
  PhoneE164Schema,
  type GoalInterest,
  type ProfileUpdateInput,
  type VerifiedUser,
} from '@erasmus/shared';
import { Chip } from '../components/ui/Chip';
import { PhoneInput } from '../components/ui/PhoneInput';
import { PillButton } from '../components/ui/PillButton';
import { SkeletonBlock } from '../components/ui/SkeletonBlock';
import { StatusBanner } from '../components/ui/StatusBanner';
import { TextField } from '../components/ui/TextField';
import { useAppTranslation, type TranslationKey } from '../i18n';
import { apiClient } from '../lib/api';
import { ApiClientError } from '../lib/apiClient';
import { useAuthStore } from '../store/authStore';
import {
  borderWidth,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';

export interface EditProfileScreenProps {
  readonly user: VerifiedUser;
  readonly onBack: () => void;
}

const GOAL_OPTIONS: readonly {
  readonly value: GoalInterest;
  readonly labelKey: TranslationKey;
}[] = [
  { value: 'city_tour', labelKey: 'profile.goals.cityTour' },
  { value: 'campus', labelKey: 'profile.goals.campus' },
  { value: 'social', labelKey: 'profile.goals.social' },
  { value: 'bureaucracy', labelKey: 'profile.goals.bureaucracy' },
  { value: 'academic', labelKey: 'profile.goals.academic' },
  { value: 'healthcare_info', labelKey: 'profile.goals.healthcareInfo' },
];

function getInitials(firstName: string, lastName: string): string {
  const first = firstName.trim().charAt(0).toUpperCase();
  const last = lastName.trim().charAt(0).toUpperCase();
  return `${first}${last}` || 'EU';
}

export function EditProfileScreen({ user, onBack }: EditProfileScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();
  const syncAuthState = useAuthStore((s) => s.syncAuthState);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [avatarUri, setAvatarUri] = useState<string | null>(user.avatarUrl);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [district, setDistrict] = useState('');
  const [goals, setGoals] = useState<readonly GoalInterest[]>(user.goals);

  const [homePhoneMasked, setHomePhoneMasked] = useState('');
  const [secondaryPhoneMasked, setSecondaryPhoneMasked] = useState<
    string | null
  >(null);
  const [newHomePhone, setNewHomePhone] = useState('');
  const [newSecondaryPhone, setNewSecondaryPhone] = useState('');
  const [removeBackupContact, setRemoveBackupContact] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiClient.getProfileSettings();
      setDistrict(data.approximateDistrict ?? '');
      setHomePhoneMasked(data.homePhoneMasked);
      setSecondaryPhoneMasked(data.secondaryEmergencyPhoneMasked);
      if (data.authState.status === 'authenticated') {
        setGoals(data.authState.user.goals);
        setAvatarUri(data.authState.user.avatarUrl);
        await syncAuthState(data.authState, user.email);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setLoadError(t('common.states.errorUnauthorized'));
      } else if (err instanceof ApiClientError && err.status === 403) {
        setLoadError(t('common.states.errorForbidden'));
      } else if (err instanceof ApiClientError && err.status === 0) {
        setLoadError(t('common.states.errorOffline'));
      } else {
        setLoadError(t('common.states.errorGeneric'));
      }
    } finally {
      setLoading(false);
    }
  }, [syncAuthState, t, user.email]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const toggleGoal = (goal: GoalInterest) => {
    setGoals((prev) => {
      if (prev.includes(goal)) {
        return prev.filter((item) => item !== goal);
      }
      if (prev.length >= 6) {
        return prev;
      }
      return [...prev, goal];
    });
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handlePickAvatar = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErrorMessage(t('editProfile.photoError'));
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });

    if (picked.canceled || picked.assets[0] === undefined) {
      return;
    }

    setUploadingAvatar(true);
    try {
      const asset = picked.assets[0];
      const manipulated = await ImageManipulator.manipulateAsync(
        asset.uri,
        [{ resize: { width: 512, height: 512 } }],
        {
          compress: 0.82,
          format: ImageManipulator.SaveFormat.JPEG,
        },
      );

      const uploaded = await apiClient.uploadProfileAvatar({
        uri: manipulated.uri,
        name: 'avatar.jpg',
        mimeType: 'image/jpeg',
      });
      setAvatarUri(manipulated.uri);
      if (uploaded.exifStripped) {
        const refreshed = await apiClient.getProfileSettings();
        await syncAuthState(refreshed.authState, user.email);
      }
      setSuccessMessage(t('editProfile.photoUpdatedBanner'));
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setErrorMessage(t('common.states.errorUnauthorized'));
      } else if (err instanceof ApiClientError && err.status === 0) {
        setErrorMessage(t('common.states.errorOffline'));
      } else {
        setErrorMessage(t('editProfile.photoError'));
      }
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    if (saving) {
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);

    if (goals.length === 0) {
      setErrorMessage(t('editProfile.interestsError'));
      return;
    }

    const trimmedHome = newHomePhone.trim();
    const trimmedSecondary = newSecondaryPhone.trim();

    if (trimmedHome.length > 0 && !PhoneE164Schema.safeParse(trimmedHome).success) {
      setErrorMessage(t('editProfile.phoneInvalidError'));
      return;
    }

    if (
      !removeBackupContact &&
      trimmedSecondary.length > 0 &&
      !PhoneE164Schema.safeParse(trimmedSecondary).success
    ) {
      setErrorMessage(t('editProfile.phoneInvalidError'));
      return;
    }

    if (
      !removeBackupContact &&
      trimmedHome.length > 0 &&
      trimmedSecondary.length > 0 &&
      trimmedHome === trimmedSecondary
    ) {
      setErrorMessage(t('editProfile.phoneDuplicateError'));
      return;
    }

    const payload: ProfileUpdateInput = {
      goals: [...goals],
      approximate_district: district.trim().length > 0 ? district.trim() : null,
      ...(trimmedHome.length > 0 ? { home_phone: trimmedHome } : {}),
      ...(removeBackupContact
        ? { secondary_emergency_phone: null }
        : trimmedSecondary.length > 0
          ? { secondary_emergency_phone: trimmedSecondary }
          : {}),
    };

    setSaving(true);
    try {
      const updated = await apiClient.updateProfile(payload);
      setDistrict(updated.approximateDistrict ?? '');
      setHomePhoneMasked(updated.homePhoneMasked);
      setSecondaryPhoneMasked(updated.secondaryEmergencyPhoneMasked);
      setNewHomePhone('');
      setNewSecondaryPhone('');
      setRemoveBackupContact(false);
      await syncAuthState(updated.authState, user.email);
      setSuccessMessage(t('editProfile.savedBanner'));
    } catch (err) {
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
      setSaving(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.frame}>
            <View style={styles.topRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.actions.back')}
                onPress={onBack}
                testID="edit-profile-back-button"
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
                {t('editProfile.title')}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                {t('editProfile.subtitle')}
              </Text>
            </View>

            {loadError ? (
              <View style={styles.errorBox}>
                <StatusBanner tone="error" message={loadError} />
                <PillButton
                  label={t('common.actions.retry')}
                  variant="secondary"
                  onPress={() => void loadSettings()}
                />
              </View>
            ) : null}

            {errorMessage ? (
              <StatusBanner tone="error" message={errorMessage} />
            ) : null}

            {successMessage ? (
              <StatusBanner tone="success" message={successMessage} />
            ) : null}

            {loading ? (
              <View
                accessibilityLabel={t('editProfile.loadingLabel')}
                style={styles.skeletonWrap}
              >
                <SkeletonBlock widthPercent="100%" height={76} rounded="card" />
                <SkeletonBlock widthPercent="100%" height={64} rounded="input" />
                <SkeletonBlock widthPercent="100%" height={96} rounded="input" />
                <SkeletonBlock widthPercent="100%" height={64} rounded="input" />
              </View>
            ) : (
              <>
                {/* Profile Photo */}
                <View
                  style={[
                    styles.sectionBlock,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    {t('editProfile.photoTitle')}
                  </Text>
                  <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
                    {t('editProfile.photoHint')}
                  </Text>

                  <View style={styles.photoRow}>
                    {avatarUri ? (
                      <Image
                        source={{ uri: avatarUri }}
                        accessibilityLabel={user.firstName}
                        style={[styles.avatar, { borderColor: theme.border }]}
                      />
                    ) : (
                      <View
                        style={[
                          styles.avatarFallback,
                          {
                            backgroundColor: theme.primaryTint,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.avatarInitials,
                            { color: theme.primary },
                          ]}
                        >
                          {getInitials(user.firstName, user.lastName)}
                        </Text>
                      </View>
                    )}

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('editProfile.photoAction')}
                      disabled={uploadingAvatar || saving}
                      onPress={() => void handlePickAvatar()}
                      testID="edit-profile-avatar-button"
                      style={({ pressed }) => [
                        styles.photoButton,
                        {
                          backgroundColor: theme.surfaceAlt,
                          opacity:
                            uploadingAvatar || saving
                              ? 0.55
                              : pressed
                                ? 0.82
                                : 1,
                        },
                      ]}
                    >
                      <Camera
                        size={17}
                        strokeWidth={1.75}
                        color={theme.textPrimary}
                      />
                      <Text
                        style={[
                          styles.photoButtonText,
                          { color: theme.textPrimary },
                        ]}
                      >
                        {uploadingAvatar
                          ? t('editProfile.photoUploading')
                          : t('editProfile.photoAction')}
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Approximate District */}
                <View
                  style={[
                    styles.sectionBlock,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    {t('editProfile.districtTitle')}
                  </Text>
                  <TextField
                    label={t('editProfile.districtLabel')}
                    value={district}
                    onChangeText={(val) => {
                      setDistrict(val);
                      setSuccessMessage(null);
                    }}
                    placeholder={t('editProfile.districtPlaceholder')}
                    helperText={t('editProfile.districtHint')}
                    editable={!saving}
                    testID="edit-profile-district-input"
                  />
                </View>

                {/* Interests */}
                <View
                  style={[
                    styles.sectionBlock,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    {t('editProfile.interestsTitle')}
                  </Text>
                  <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
                    {t('editProfile.interestsHint')}
                  </Text>
                  <View style={styles.chipsWrap}>
                    {GOAL_OPTIONS.map((item) => (
                      <Chip
                        key={item.value}
                        label={t(item.labelKey)}
                        selected={goals.includes(item.value)}
                        disabled={saving}
                        onPress={() => toggleGoal(item.value)}
                        testID={`edit-goal-${item.value}`}
                      />
                    ))}
                  </View>
                </View>

                {/* Emergency Contacts */}
                <View style={styles.contactsSection}>
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    {t('editProfile.contactsTitle')}
                  </Text>
                  <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
                    {t('editProfile.contactsHint')}
                  </Text>

                  <View
                    style={[
                      styles.maskedInfoList,
                      {
                        borderTopColor: theme.border,
                        borderBottomColor: theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.maskedRow,
                        { borderBottomColor: theme.border },
                      ]}
                    >
                      <Text
                        style={[styles.maskedLabel, { color: theme.textMuted }]}
                      >
                        {t('editProfile.currentPrimaryLabel')}
                      </Text>
                      <Text
                        style={[
                          styles.maskedValue,
                          { color: theme.textPrimary },
                        ]}
                      >
                        {homePhoneMasked}
                      </Text>
                    </View>
                    <View style={styles.maskedRowLast}>
                      <Text
                        style={[styles.maskedLabel, { color: theme.textMuted }]}
                      >
                        {t('editProfile.currentBackupLabel')}
                      </Text>
                      <Text
                        style={[
                          styles.maskedValue,
                          { color: theme.textPrimary },
                        ]}
                      >
                        {removeBackupContact
                          ? t('editProfile.currentBackupNone')
                          : (secondaryPhoneMasked ??
                            t('editProfile.currentBackupNone'))}
                      </Text>
                    </View>
                  </View>

                  <PhoneInput
                    label={t('editProfile.newPrimaryLabel')}
                    value={newHomePhone}
                    onChangeValue={(val) => {
                      setNewHomePhone(val);
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    placeholder={t('editProfile.newPrimaryPlaceholder')}
                    disabled={saving}
                    testID="edit-primary-phone"
                  />

                  <PhoneInput
                    label={t('editProfile.newBackupLabel')}
                    value={newSecondaryPhone}
                    onChangeValue={(val) => {
                      setNewSecondaryPhone(val);
                      setRemoveBackupContact(false);
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    placeholder={t('editProfile.newBackupPlaceholder')}
                    disabled={saving}
                    testID="edit-secondary-phone"
                  />

                  {secondaryPhoneMasked && !removeBackupContact ? (
                    <PillButton
                      label={t('editProfile.removeBackupAction')}
                      variant="ghost"
                      disabled={saving}
                      onPress={() => {
                        setNewSecondaryPhone('');
                        setRemoveBackupContact(true);
                        setSuccessMessage(null);
                      }}
                      testID="edit-remove-backup-button"
                    />
                  ) : removeBackupContact ? (
                    <Text
                      style={[styles.sectionHint, { color: theme.amber }]}
                    >
                      {t('editProfile.backupRemovedHint')}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.submitWrap}>
                  <PillButton
                    label={t('editProfile.saveAction')}
                    loadingLabel={t('editProfile.savingAction')}
                    loading={saving}
                    onPress={() => void handleSave()}
                    testID="edit-profile-save-button"
                  />
                </View>
              </>
            )}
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
    paddingTop: spacing[4],
    paddingBottom: spacing[8],
    alignItems: 'center',
  },
  frame: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    gap: spacing[5],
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
  skeletonWrap: {
    gap: spacing[4],
  },
  sectionBlock: {
    gap: spacing[3],
    paddingBottom: spacing[5],
    borderBottomWidth: borderWidth.hairline,
  },
  contactsSection: {
    gap: spacing[3],
  },
  sectionTitle: {
    ...typography.h3,
  },
  sectionHint: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
  },
  avatarFallback: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    ...typography.h2,
    fontSize: 20,
  },
  photoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    borderRadius: radius.pill,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    minHeight: layout.minTouchTarget,
  },
  photoButtonText: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  maskedInfoList: {
    borderTopWidth: borderWidth.hairline,
    borderBottomWidth: borderWidth.hairline,
  },
  maskedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[3],
    borderBottomWidth: borderWidth.hairline,
    gap: spacing[3],
  },
  maskedRowLast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[3],
    gap: spacing[3],
  },
  maskedLabel: {
    ...typography.caption,
  },
  maskedValue: {
    ...typography.mono,
    fontSize: 12,
    fontWeight: '600',
  },
  submitWrap: {
    paddingTop: spacing[2],
  },
});
