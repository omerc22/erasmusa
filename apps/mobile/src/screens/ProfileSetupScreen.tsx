import { useEffect, useState } from 'react';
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
import { StatusBar } from 'expo-status-bar';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Check, User } from 'lucide-react-native';
import {
  ProfileOnboardingRequestSchema,
  searchUniversities,
  type OnboardingDegreeLevel,
  type OnboardingGoal,
  type OnboardingNameVisibility,
  type PartialUser,
  type UniversitySearchItem,
} from '@erasmus/shared';
import { Chip } from '../components/ui/Chip';
import { OnboardingProgress } from '../components/ui/OnboardingProgress';
import { PhoneInput } from '../components/ui/PhoneInput';
import { PillButton } from '../components/ui/PillButton';
import { StatusBanner } from '../components/ui/StatusBanner';
import { TextField } from '../components/ui/TextField';
import { useAppTranslation, type TranslationKey } from '../i18n';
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

const DEGREE_OPTIONS: readonly {
  readonly value: OnboardingDegreeLevel;
  readonly labelKey: TranslationKey;
}[] = [
  { value: 'undergraduate', labelKey: 'profileSetup.degreeUndergraduate' },
  { value: 'graduate', labelKey: 'profileSetup.degreeGraduate' },
  { value: 'phd', labelKey: 'profileSetup.degreePhd' },
  { value: 'scholar', labelKey: 'profileSetup.degreeScholar' },
];

const VISIBILITY_OPTIONS: readonly {
  readonly value: OnboardingNameVisibility;
  readonly labelKey: TranslationKey;
}[] = [
  { value: 'full', labelKey: 'profileSetup.nameVisibilityFull' },
  { value: 'first_only', labelKey: 'profileSetup.nameVisibilityFirstOnly' },
  { value: 'initials', labelKey: 'profileSetup.nameVisibilityInitials' },
];

const GOAL_OPTIONS: readonly {
  readonly value: OnboardingGoal;
  readonly labelKey: TranslationKey;
}[] = [
  { value: 'city_tour', labelKey: 'profileSetup.goals.city_tour' },
  { value: 'meet_new_people', labelKey: 'profileSetup.goals.meet_new_people' },
  {
    value: 'campus_orientation',
    labelKey: 'profileSetup.goals.campus_orientation',
  },
  {
    value: 'healthcare_insurance',
    labelKey: 'profileSetup.goals.healthcare_insurance',
  },
  {
    value: 'bureaucracy_permit',
    labelKey: 'profileSetup.goals.bureaucracy_permit',
  },
  { value: 'housing_tips', labelKey: 'profileSetup.goals.housing_tips' },
  {
    value: 'public_transport',
    labelKey: 'profileSetup.goals.public_transport',
  },
];

interface ProfileFieldErrors {
  firstName?: string;
  lastName?: string;
  homePhone?: string;
  secondaryEmergencyPhone?: string;
  homeUniversityName?: string;
  homeCity?: string;
  age?: string;
  goals?: string;
}

export interface ProfileSetupScreenProps {
  readonly user: PartialUser;
  readonly onOpenLearningAgreement?: () => void;
}

export function ProfileSetupScreen({
  user,
  onOpenLearningAgreement,
}: ProfileSetupScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();
  const syncAuthState = useAuthStore((s) => s.syncAuthState);
  const logout = useAuthStore((s) => s.logout);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [ageText, setAgeText] = useState('22');
  const [nameVisibility, setNameVisibility] =
    useState<OnboardingNameVisibility>('initials');
  const [degreeLevel, setDegreeLevel] =
    useState<OnboardingDegreeLevel>('undergraduate');

  const [homePhone, setHomePhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');

  const [homeUniversityName, setHomeUniversityName] = useState(
    user.homeUniversityName ?? '',
  );
  const [homeCity, setHomeCity] = useState(user.homeCityName ?? '');

  const [hostSearchQuery, setHostSearchQuery] = useState('');
  const [hostResults, setHostResults] = useState<
    readonly UniversitySearchItem[]
  >([]);
  const [searchingHost, setSearchingHost] = useState(false);
  const [hostUniversityId, setHostUniversityId] = useState<string | null>(
    user.hostUniversityId,
  );
  const [hostUniversityName, setHostUniversityName] = useState(
    user.hostUniversityName ?? '',
  );
  const [hostCity, setHostCity] = useState(user.hostCityName ?? '');

  const [goals, setGoals] = useState<readonly OnboardingGoal[]>(['city_tour']);

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [avatarReady, setAvatarReady] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearchingHost(true);
      void apiClient
        .searchUniversities(hostSearchQuery, 8)
        .then((res) => {
          if (!cancelled) {
            setHostResults(res.items);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setHostResults(
              searchUniversities(hostSearchQuery, 8).map((u) => ({
                id: u.id,
                name: u.name,
                erasmus_code: u.erasmus_code,
                city: u.city,
                country: u.country,
                domain: u.domain,
              })),
            );
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSearchingHost(false);
          }
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hostSearchQuery]);

  const toggleGoal = (goal: OnboardingGoal) => {
    setGoals((prev) => {
      if (prev.includes(goal)) {
        return prev.filter((item) => item !== goal);
      }
      if (prev.length >= 6) {
        return prev;
      }
      return [...prev, goal];
    });
  };

  const handlePickAndUploadPhoto = async () => {
    setFormError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setFormError(t('profileSetup.photoUploadError'));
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

      setAvatarUri(manipulated.uri);

      const uploaded = await apiClient.uploadProfileAvatar({
        uri: manipulated.uri,
        name: 'avatar.jpg',
        mimeType: 'image/jpeg',
      });
      setAvatarReady(uploaded.exifStripped);
    } catch {
      setFormError(t('profileSetup.photoUploadError'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = async () => {
    setFormError(null);
    setFieldErrors({});

    const normalizedSecondary = secondaryPhone.trim();
    const parsed = ProfileOnboardingRequestSchema.safeParse({
      firstName,
      lastName,
      homePhone,
      secondaryEmergencyPhone:
        normalizedSecondary.length > 0 ? normalizedSecondary : null,
      homeCity,
      homeUniversityId: user.university_id,
      homeUniversityName,
      hostCity: hostCity.trim().length > 0 ? hostCity.trim() : null,
      hostUniversityId,
      hostUniversityName:
        hostUniversityName.trim().length > 0
          ? hostUniversityName.trim()
          : null,
      degreeLevel,
      age: Number(ageText),
      goals,
      nameVisibility,
      languages: ['en'],
    });

    if (!parsed.success) {
      const nextErrors: ProfileFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'firstName') {
          nextErrors.firstName = t('profileSetup.errors.firstNameRequired');
        } else if (key === 'lastName') {
          nextErrors.lastName = t('profileSetup.errors.lastNameRequired');
        } else if (key === 'homePhone') {
          nextErrors.homePhone = t('profileSetup.errors.homePhoneInvalid');
        } else if (key === 'secondaryEmergencyPhone') {
          nextErrors.secondaryEmergencyPhone = t(
            'profileSetup.errors.secondaryPhoneInvalid',
          );
        } else if (key === 'homeUniversityName') {
          nextErrors.homeUniversityName = t(
            'profileSetup.errors.homeUniversityRequired',
          );
        } else if (key === 'homeCity') {
          nextErrors.homeCity = t('profileSetup.errors.homeCityRequired');
        } else if (key === 'age') {
          nextErrors.age = t('profileSetup.errors.ageRange');
        } else if (key === 'goals') {
          nextErrors.goals = t('profileSetup.errors.goalsRequired');
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const response = await apiClient.completeProfileOnboarding(parsed.data);
      await syncAuthState(response.authState, user.email);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 0) {
          setFormError(t('common.states.errorOffline'));
        } else {
          setFormError(error.message);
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
            <OnboardingProgress currentStep={4} totalSteps={4} />

            <View style={styles.headerBlock}>
              <Text
                accessibilityRole="header"
                style={[styles.title, { color: theme.textPrimary }]}
              >
                {t('profileSetup.title')}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                {t('profileSetup.subtitle')}
              </Text>
            </View>

            {formError ? (
              <StatusBanner message={formError} tone="error" />
            ) : null}

            <View style={styles.avatarSection}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  avatarUri
                    ? t('profileSetup.photoChangeAction')
                    : t('profileSetup.photoPickAction')
                }
                disabled={uploadingAvatar || submitting}
                onPress={() => void handlePickAndUploadPhoto()}
                testID="profile-avatar-picker"
                style={({ pressed }) => [
                  styles.avatarContainer,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                {avatarUri ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={[styles.avatarImg, { borderColor: theme.border }]}
                  />
                ) : (
                  <View
                    style={[
                      styles.avatarPlaceholder,
                      {
                        backgroundColor: theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <User size={32} strokeWidth={1.6} color={theme.textMuted} />
                  </View>
                )}
                <View
                  style={[
                    styles.avatarBadge,
                    {
                      backgroundColor: avatarReady ? theme.sage : theme.primary,
                      borderColor: theme.bg,
                    },
                  ]}
                >
                  {avatarReady ? (
                    <Check size={14} strokeWidth={2.5} color={theme.onPrimary} />
                  ) : (
                    <Camera size={14} strokeWidth={2} color={theme.onPrimary} />
                  )}
                </View>
              </Pressable>

              <Text style={[styles.photoHint, { color: theme.textMuted }]}>
                {uploadingAvatar
                  ? t('profileSetup.photoUploadingAction')
                  : t('profileSetup.photoHint')}
              </Text>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {t('profileSetup.identitySectionTitle')}
              </Text>

              <TextField
                label={t('profileSetup.firstNameLabel')}
                placeholder={t('profileSetup.firstNamePlaceholder')}
                value={firstName}
                onChangeText={setFirstName}
                editable={!submitting}
                errorText={fieldErrors.firstName}
                testID="profile-first-name"
              />

              <TextField
                label={t('profileSetup.lastNameLabel')}
                placeholder={t('profileSetup.lastNamePlaceholder')}
                value={lastName}
                onChangeText={setLastName}
                editable={!submitting}
                errorText={fieldErrors.lastName}
                testID="profile-last-name"
              />

              <TextField
                label={t('profileSetup.ageLabel')}
                placeholder={t('profileSetup.agePlaceholder')}
                value={ageText}
                onChangeText={(val) => setAgeText(val.replace(/\D/g, '').slice(0, 2))}
                keyboardType="number-pad"
                editable={!submitting}
                errorText={fieldErrors.age}
                testID="profile-age"
              />

              <View style={styles.chipSection}>
                <Text style={[styles.subLabel, { color: theme.textPrimary }]}>
                  {t('profileSetup.degreeLevelLabel')}
                </Text>
                <View style={styles.chipRow}>
                  {DEGREE_OPTIONS.map((option) => (
                    <Chip
                      key={option.value}
                      label={t(option.labelKey)}
                      selected={degreeLevel === option.value}
                      disabled={submitting}
                      onPress={() => setDegreeLevel(option.value)}
                    />
                  ))}
                </View>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text
                  style={[styles.sectionTitle, { color: theme.textPrimary }]}
                >
                  {t('profileSetup.contactSectionTitle')}
                </Text>
                <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
                  {t('profileSetup.contactPrivacyHint')}
                </Text>
              </View>

              <PhoneInput
                label={t('profileSetup.homePhoneLabel')}
                placeholder={t('profileSetup.homePhonePlaceholder')}
                value={homePhone}
                onChangeValue={setHomePhone}
                disabled={submitting}
                errorText={fieldErrors.homePhone}
                testID="profile-home-phone"
              />

              <PhoneInput
                label={t('profileSetup.secondaryPhoneLabel')}
                placeholder={t('profileSetup.secondaryPhonePlaceholder')}
                value={secondaryPhone}
                onChangeValue={setSecondaryPhone}
                disabled={submitting}
                errorText={fieldErrors.secondaryEmergencyPhone}
                testID="profile-secondary-phone"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {t('profileSetup.academicSectionTitle')}
              </Text>

              <TextField
                label={t('profileSetup.homeUniversityLabel')}
                placeholder={t('profileSetup.homeUniversityPlaceholder')}
                value={homeUniversityName}
                onChangeText={setHomeUniversityName}
                editable={!submitting}
                errorText={fieldErrors.homeUniversityName}
              />

              <TextField
                label={t('profileSetup.homeCityLabel')}
                placeholder={t('profileSetup.homeCityPlaceholder')}
                value={homeCity}
                onChangeText={setHomeCity}
                editable={!submitting}
                errorText={fieldErrors.homeCity}
              />

              {user.role === 'incoming' ? (
                <>
                  <TextField
                    label={t('profileSetup.hostUniversityLabel')}
                    placeholder={t('profileSetup.hostUniversitySearchPlaceholder')}
                    value={hostSearchQuery}
                    onChangeText={setHostSearchQuery}
                    editable={!submitting}
                  />

                  {searchingHost ? (
                    <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
                      {t('profileSetup.searchingUniversities')}
                    </Text>
                  ) : hostResults.length > 0 && hostSearchQuery.trim().length > 0 ? (
                    <View style={styles.uniList}>
                      {hostResults.map((uni) => {
                        const isSelected = hostUniversityId === uni.id;
                        return (
                          <Pressable
                            key={uni.id}
                            accessibilityRole="button"
                            onPress={() => {
                              setHostUniversityId(uni.id);
                              setHostUniversityName(uni.name);
                              setHostCity(uni.city);
                              setHostSearchQuery('');
                            }}
                            style={[
                              styles.uniRow,
                              {
                                borderBottomColor: theme.border,
                                backgroundColor: isSelected
                                  ? theme.primaryTint
                                  : 'transparent',
                              },
                            ]}
                          >
                            <View style={styles.uniRowText}>
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.uniName,
                                  { color: theme.textPrimary },
                                ]}
                              >
                                {uni.name}
                              </Text>
                              <Text
                                style={[
                                  styles.uniMeta,
                                  { color: theme.textMuted },
                                ]}
                              >
                                {`${uni.city} · ${uni.country}`}
                              </Text>
                            </View>
                            {isSelected ? (
                              <Check
                                size={16}
                                strokeWidth={2}
                                color={theme.primary}
                              />
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}

                  {hostUniversityName ? (
                    <Text style={[styles.selectedUni, { color: theme.primary }]}>
                      {hostUniversityName}
                    </Text>
                  ) : null}

                  <TextField
                    label={t('profileSetup.hostCityLabel')}
                    placeholder={t('profileSetup.hostCityPlaceholder')}
                    value={hostCity}
                    onChangeText={setHostCity}
                    editable={!submitting}
                  />

                  {onOpenLearningAgreement ? (
                    <PillButton
                      label={t('profile.learningAgreementUpload')}
                      variant="secondary"
                      disabled={submitting}
                      onPress={onOpenLearningAgreement}
                    />
                  ) : null}
                </>
              ) : null}
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text
                  style={[styles.sectionTitle, { color: theme.textPrimary }]}
                >
                  {t('profileSetup.goalsSectionTitle')}
                </Text>
                <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
                  {t('profileSetup.goalsHint')}
                </Text>
              </View>

              <View style={styles.chipRow}>
                {GOAL_OPTIONS.map((option) => (
                  <Chip
                    key={option.value}
                    label={t(option.labelKey)}
                    selected={goals.includes(option.value)}
                    disabled={submitting}
                    onPress={() => toggleGoal(option.value)}
                  />
                ))}
              </View>

              {fieldErrors.goals ? (
                <Text
                  accessibilityRole="alert"
                  style={[styles.errorText, { color: theme.coral }]}
                >
                  {fieldErrors.goals}
                </Text>
              ) : null}
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {t('profileSetup.privacySectionTitle')}
              </Text>
              <Text style={[styles.subLabel, { color: theme.textMuted }]}>
                {t('profileSetup.nameVisibilityLabel')}
              </Text>
              <View style={styles.chipRow}>
                {VISIBILITY_OPTIONS.map((option) => (
                  <Chip
                    key={option.value}
                    label={t(option.labelKey)}
                    selected={nameVisibility === option.value}
                    disabled={submitting}
                    onPress={() => setNameVisibility(option.value)}
                  />
                ))}
              </View>
            </View>

            <View style={styles.actions}>
              <PillButton
                label={t('profileSetup.submitAction')}
                loadingLabel={t('profileSetup.submittingAction')}
                loading={submitting}
                disabled={uploadingAvatar}
                onPress={() => void handleSubmit()}
                testID="profile-submit-button"
              />

              <PillButton
                label={t('common.actions.signOut')}
                variant="ghost"
                disabled={submitting}
                onPress={() => void logout()}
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
  avatarSection: {
    alignItems: 'center',
    gap: spacing[3],
  },
  avatarContainer: {
    position: 'relative',
    width: 88,
    height: 88,
  },
  avatarImg: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
  },
  avatarPlaceholder: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoHint: {
    ...typography.bodySmall,
    textAlign: 'center',
  },
  divider: {
    height: borderWidth.hairline,
    width: '100%',
  },
  section: {
    gap: spacing[4],
  },
  sectionHeader: {
    gap: spacing[1],
  },
  sectionTitle: {
    ...typography.h2,
  },
  sectionHint: {
    ...typography.bodySmall,
  },
  subLabel: {
    ...typography.label,
    fontSize: 13,
    fontWeight: '600',
  },
  chipSection: {
    gap: spacing[2],
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  uniList: {
    width: '100%',
  },
  uniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[2],
    borderBottomWidth: borderWidth.hairline,
    borderRadius: radius.input,
  },
  uniRowText: {
    flex: 1,
    gap: 2,
  },
  uniName: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  uniMeta: {
    ...typography.caption,
  },
  selectedUni: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  errorText: {
    ...typography.bodySmall,
    fontWeight: '500',
  },
  actions: {
    gap: spacing[3],
    paddingBottom: spacing[6],
  },
});
