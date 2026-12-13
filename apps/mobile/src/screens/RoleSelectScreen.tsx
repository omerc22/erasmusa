import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Check, Compass, Plane } from 'lucide-react-native';
import type { UserRole } from '@erasmus/shared';
import { OnboardingProgress } from '../components/ui/OnboardingProgress';
import { PillButton } from '../components/ui/PillButton';
import { StatusBanner } from '../components/ui/StatusBanner';
import { useAppTranslation, type TranslationKey } from '../i18n';
import { apiClient, ApiClientError } from '../lib/api';
import {
  borderWidth,
  getCardElevation,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';

interface RoleOptionConfig {
  readonly role: UserRole;
  readonly tagKey: TranslationKey;
  readonly titleKey: TranslationKey;
  readonly descriptionKey: TranslationKey;
  readonly Icon: typeof Plane;
}

const ROLE_OPTIONS: readonly RoleOptionConfig[] = [
  {
    role: 'incoming',
    tagKey: 'roleSelect.incomingTag',
    titleKey: 'roleSelect.incomingTitle',
    descriptionKey: 'roleSelect.incomingDescription',
    Icon: Plane,
  },
  {
    role: 'local_buddy',
    tagKey: 'roleSelect.localTag',
    titleKey: 'roleSelect.localTitle',
    descriptionKey: 'roleSelect.localDescription',
    Icon: Compass,
  },
];

export interface RoleSelectScreenProps {
  readonly initialRole?: UserRole;
  readonly onRoleSaved: (role: UserRole) => void;
}

export function RoleSelectScreen({
  initialRole = 'incoming',
  onRoleSaved,
}: RoleSelectScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();

  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSave = async () => {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const updated = await apiClient.updateRole({ role: selectedRole });
      onRoleSaved(updated.role);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMessage(
          error.status === 0
            ? t('common.states.errorOffline')
            : error.message,
        );
      } else {
        setErrorMessage(t('common.states.errorGeneric'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.frame}>
          <OnboardingProgress currentStep={1} totalSteps={4} />

          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.textPrimary }]}
            >
              {t('roleSelect.title')}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {t('roleSelect.subtitle')}
            </Text>
          </View>

          {errorMessage ? (
            <StatusBanner message={errorMessage} tone="error" />
          ) : null}

          <View style={styles.optionsList}>
            {ROLE_OPTIONS.map((option) => {
              const isSelected = selectedRole === option.role;
              const Icon = option.Icon;
              return (
                <Pressable
                  key={option.role}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected, disabled: submitting }}
                  disabled={submitting}
                  onPress={() => setSelectedRole(option.role)}
                  testID={`role-option-${option.role}`}
                  style={({ pressed }) => [
                    styles.card,
                    elevation,
                    {
                      backgroundColor: theme.surface,
                      borderColor: isSelected ? theme.primary : theme.border,
                      borderWidth: isSelected
                        ? borderWidth.focus
                        : borderWidth.hairline,
                      opacity: pressed ? 0.9 : 1,
                    },
                  ]}
                >
                  <View style={styles.cardTop}>
                    <View
                      style={[
                        styles.iconCircle,
                        {
                          backgroundColor: isSelected
                            ? theme.primaryTint
                            : theme.surfaceAlt,
                        },
                      ]}
                    >
                      <Icon
                        size={20}
                        strokeWidth={1.75}
                        color={isSelected ? theme.primary : theme.textPrimary}
                      />
                    </View>
                    <View
                      style={[
                        styles.radioDot,
                        {
                          borderColor: isSelected ? theme.primary : theme.border,
                          backgroundColor: isSelected
                            ? theme.primary
                            : 'transparent',
                        },
                      ]}
                    >
                      {isSelected ? (
                        <Check
                          size={14}
                          strokeWidth={2.5}
                          color={theme.onPrimary}
                        />
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.cardText}>
                    <Text
                      style={[styles.cardTitle, { color: theme.textPrimary }]}
                    >
                      {t(option.titleKey)}
                    </Text>
                    <Text
                      style={[styles.cardDesc, { color: theme.textMuted }]}
                    >
                      {t(option.descriptionKey)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.note, { color: theme.textMuted }]}>
            {t('roleSelect.verificationNote')}
          </Text>

          <PillButton
            label={t('roleSelect.continueAction')}
            loadingLabel={t('roleSelect.savingAction')}
            loading={submitting}
            onPress={() => void handleSave()}
            testID="role-continue-button"
          />
        </View>
      </ScrollView>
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
  header: {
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
  optionsList: {
    gap: spacing[4],
  },
  card: {
    borderRadius: radius.card,
    padding: spacing[5],
    gap: spacing[4],
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: {
    gap: spacing[1],
  },
  cardTitle: {
    ...typography.h2,
  },
  cardDesc: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  note: {
    ...typography.bodySmall,
    textAlign: 'center',
  },
});
