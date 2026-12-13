import { useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  Award,
  Check,
  ChevronRight,
  Eye,
  Globe,
  Phone,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react-native';
import type {
  NameDisplayMode,
  ProfileStatsResponse,
  VerifiedUser,
} from '@erasmus/shared';
import { PillButton } from '../components/ui/PillButton';
import { useAppTranslation } from '../i18n';
import { apiClient } from '../lib/api';
import {
  borderWidth,
  getCardElevation,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';

export interface ProfileScreenProps {
  readonly user: VerifiedUser;
  readonly onSignOut: () => Promise<void>;
  readonly onOpenBuddyHistory?: () => void;
  readonly onOpenEditProfile?: () => void;
  readonly onOpenEmergencyContacts?: () => void;
  readonly onOpenDisplayNamePrivacy?: () => void;
  readonly onOpenPrivacyPermissions?: () => void;
}

function getInitials(firstName: string, lastName: string): string {
  const first = firstName.trim().charAt(0).toUpperCase();
  const last = lastName.trim().charAt(0).toUpperCase();
  return `${first}${last}` || 'EU';
}

function formatNameVisibility(
  mode: NameDisplayMode,
  t: ReturnType<typeof useAppTranslation>['t'],
): string {
  switch (mode) {
    case 'full':
      return t('profile.nameVisibilityFull');
    case 'first':
      return t('profile.nameVisibilityFirst');
    case 'initials':
      return t('profile.nameVisibilityInitials');
  }
}

export function ProfileScreen({
  user,
  onSignOut,
  onOpenBuddyHistory,
  onOpenEditProfile,
  onOpenEmergencyContacts,
  onOpenDisplayNamePrivacy,
  onOpenPrivacyPermissions,
}: ProfileScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();
  const [buddyStats, setBuddyStats] = useState<ProfileStatsResponse | null>(
    null,
  );
  const [languageModalVisible, setLanguageModalVisible] = useState(false);

  useEffect(() => {
    if (user.role !== 'local_buddy') {
      return;
    }
    let cancelled = false;
    const fetchStats = async () => {
      try {
        const res = await apiClient.getProfileStats();
        if (!cancelled) {
          setBuddyStats(res);
        }
      } catch {
        // Silent best-effort preview; full error handling lives in BuddyHistoryScreen.
      }
    };
    void fetchStats();
    return () => {
      cancelled = true;
    };
  }, [user.role]);

  const fullName = `${user.firstName} ${user.lastName}`.trim();
  const roleLabel =
    user.role === 'incoming'
      ? t('matching.roleIncoming')
      : t('matching.roleLocalBuddy');

  const menuRows: readonly {
    readonly key: string;
    readonly title: string;
    readonly subtitle: string;
    readonly iconBg: string;
    readonly iconColor: string;
    readonly Icon: typeof SlidersHorizontal;
    readonly onPress?: () => void;
    readonly testID: string;
  }[] = [
    ...(user.role === 'local_buddy' && onOpenBuddyHistory
      ? [
          {
            key: 'buddy-history',
            title: t('profile.buddyHistoryTitle'),
            subtitle:
              buddyStats && buddyStats.averageRating !== null
                ? t('profile.buddyHistoryStatsPreview', {
                    count: buddyStats.studentsHelpedCount,
                    rating: buddyStats.averageRating.toFixed(1),
                  })
                : buddyStats && buddyStats.studentsHelpedCount > 0
                  ? t('profile.buddyHistoryStatsHelpedOnly', {
                      count: buddyStats.studentsHelpedCount,
                    })
                  : t('profile.buddyHistorySubtitle'),
            iconBg: theme.amberTint,
            iconColor: theme.amber,
            Icon: Award,
            onPress: onOpenBuddyHistory,
            testID: 'profile-buddy-history-row',
          },
        ]
      : []),
    ...(onOpenEditProfile
      ? [
          {
            key: 'edit-profile',
            title: t('profile.menu.editProfileTitle'),
            subtitle: t('profile.menu.editProfileHint'),
            iconBg: theme.surfaceAlt,
            iconColor: theme.textPrimary,
            Icon: SlidersHorizontal,
            onPress: onOpenEditProfile,
            testID: 'profile-edit-row',
          },
        ]
      : []),
    ...(onOpenEmergencyContacts
      ? [
          {
            key: 'emergency-contacts',
            title: t('profile.menu.emergencyContactsTitle'),
            subtitle: t('profile.menu.emergencyContactsHint'),
            iconBg: theme.surfaceAlt,
            iconColor: theme.textPrimary,
            Icon: Phone,
            onPress: onOpenEmergencyContacts,
            testID: 'profile-emergency-contacts-row',
          },
        ]
      : []),
    ...(onOpenDisplayNamePrivacy
      ? [
          {
            key: 'display-name-privacy',
            title: t('profile.menu.displayNameTitle'),
            subtitle: formatNameVisibility(user.nameDisplayMode, t),
            iconBg: theme.primaryTint,
            iconColor: theme.primary,
            Icon: Eye,
            onPress: onOpenDisplayNamePrivacy,
            testID: 'profile-display-name-row',
          },
        ]
      : []),
    ...(onOpenPrivacyPermissions
      ? [
          {
            key: 'privacy-permissions',
            title: t('profile.menu.privacyPermissionsTitle'),
            subtitle: t('profile.menu.privacyPermissionsHint'),
            iconBg: theme.sageTint,
            iconColor: theme.sage,
            Icon: Shield,
            onPress: onOpenPrivacyPermissions,
            testID: 'profile-privacy-permissions-row',
          },
        ]
      : []),
    {
      key: 'language',
      title: t('profile.menu.languageTitle'),
      subtitle: t('profile.menu.languageValueEnglish'),
      iconBg: theme.surfaceAlt,
      iconColor: theme.textPrimary,
      Icon: Globe,
      onPress: () => setLanguageModalVisible(true),
      testID: 'profile-language-row',
    },
  ];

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
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.textPrimary }]}
            >
              {t('profile.title')}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {t('profile.subtitle')}
            </Text>
          </View>

          <View
            style={[
              styles.heroCard,
              elevation,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            {user.avatarUrl ? (
              <Image
                source={{ uri: user.avatarUrl }}
                accessibilityLabel={fullName}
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
                <Text style={[styles.avatarInitials, { color: theme.primary }]}>
                  {getInitials(user.firstName, user.lastName)}
                </Text>
              </View>
            )}

            <View style={styles.heroMeta}>
              <Text
                numberOfLines={1}
                style={[styles.name, { color: theme.textPrimary }]}
              >
                {fullName}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.uniSummary, { color: theme.textMuted }]}
              >
                {`${user.homeUniversityName} · ${user.homeCityName}`}
              </Text>
              <View style={styles.badgesRow}>
                <View
                  style={[
                    styles.verifiedPill,
                    { backgroundColor: theme.sageTint },
                  ]}
                >
                  <ShieldCheck size={14} strokeWidth={2} color={theme.sage} />
                  <Text style={[styles.verifiedText, { color: theme.sage }]}>
                    {t('profile.verifiedStudent')}
                  </Text>
                </View>
                <View
                  style={[
                    styles.rolePill,
                    { backgroundColor: theme.primaryTint },
                  ]}
                >
                  <Text style={[styles.rolePillText, { color: theme.primary }]}>
                    {roleLabel}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <View
            style={[styles.menuBlock, { borderTopColor: theme.border }]}
          >
            {menuRows.map(
              ({
                key,
                title,
                subtitle,
                iconBg,
                iconColor,
                Icon,
                onPress,
                testID,
              }) => (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={title}
                  onPress={onPress}
                  testID={testID}
                  style={({ pressed }) => [
                    styles.menuRow,
                    {
                      borderBottomColor: theme.border,
                      backgroundColor: pressed
                        ? theme.surfaceAlt
                        : 'transparent',
                    },
                  ]}
                >
                  <View
                    style={[styles.menuIconWrap, { backgroundColor: iconBg }]}
                  >
                    <Icon size={18} strokeWidth={1.75} color={iconColor} />
                  </View>
                  <View style={styles.menuRowMeta}>
                    <Text
                      style={[
                        styles.menuRowTitle,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.menuRowSub, { color: theme.textMuted }]}
                    >
                      {subtitle}
                    </Text>
                  </View>
                  <ChevronRight
                    size={18}
                    strokeWidth={1.75}
                    color={theme.textMuted}
                  />
                </Pressable>
              ),
            )}
          </View>

          <View style={styles.actions}>
            <PillButton
              label={t('common.actions.signOut')}
              variant="ghost"
              onPress={() => void onSignOut()}
              accessibilityLabel={t('common.actions.signOut')}
              testID="profile-sign-out-button"
            />
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={languageModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLanguageModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              elevation,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              {t('profile.menu.languageSheetTitle')}
            </Text>
            <Text style={[styles.modalBody, { color: theme.textMuted }]}>
              {t('profile.menu.languageSheetBody')}
            </Text>

            <View
              style={[
                styles.langOptionRow,
                {
                  borderTopColor: theme.border,
                  borderBottomColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.menuRowTitle, { color: theme.textPrimary }]}>
                {t('profile.menu.languageValueEnglish')}
              </Text>
              <View
                style={[
                  styles.activeBadge,
                  { backgroundColor: theme.sageTint },
                ]}
              >
                <Check size={13} strokeWidth={2.5} color={theme.sage} />
                <Text style={[styles.verifiedText, { color: theme.sage }]}>
                  {t('profile.menu.languageActiveBadge')}
                </Text>
              </View>
            </View>

            <PillButton
              label={t('common.actions.close')}
              variant="secondary"
              onPress={() => setLanguageModalVisible(false)}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing[6],
    paddingTop: spacing[6],
    paddingBottom: spacing[8],
    alignItems: 'center',
  },
  frame: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    gap: spacing[6],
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
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
    borderWidth: borderWidth.hairline,
    borderRadius: radius.card,
    padding: spacing[4],
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
  },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    ...typography.h2,
    fontSize: 22,
  },
  heroMeta: {
    flex: 1,
    gap: spacing[1],
  },
  name: {
    ...typography.h2,
  },
  uniSummary: {
    ...typography.bodySmall,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing[2],
    marginTop: 2,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 4,
  },
  verifiedText: {
    ...typography.caption,
    fontWeight: '600',
  },
  rolePill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 4,
  },
  rolePillText: {
    ...typography.caption,
    fontWeight: '600',
  },
  menuBlock: {
    width: '100%',
    borderTopWidth: borderWidth.hairline,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[4],
    borderBottomWidth: borderWidth.hairline,
  },
  menuIconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRowMeta: {
    flex: 1,
    gap: 2,
  },
  menuRowTitle: {
    ...typography.bodyMedium,
    fontWeight: '600',
  },
  menuRowSub: {
    ...typography.caption,
  },
  actions: {
    paddingTop: spacing[1],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 17, 26, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing[6],
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    borderWidth: borderWidth.hairline,
    borderRadius: radius.card,
    padding: spacing[6],
    gap: spacing[4],
  },
  modalTitle: {
    ...typography.h2,
  },
  modalBody: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  langOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[3],
    borderTopWidth: borderWidth.hairline,
    borderBottomWidth: borderWidth.hairline,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 4,
  },
});
