import { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import {
  Clock,
  Compass,
  MapPin,
  ShieldCheck,
} from 'lucide-react-native';
import type {
  GoalInterest,
  MatchCard,
  VerifiedUser,
} from '@erasmus/shared';
import { HeroCityCard } from '../components/matching/HeroCityCard';
import { RateBuddySheet } from '../components/ratings/RateBuddySheet';
import { Chip } from '../components/ui/Chip';
import { LegalDocumentModal } from '../components/ui/LegalDocumentModal';
import { PillButton } from '../components/ui/PillButton';
import { SkeletonBlock } from '../components/ui/SkeletonBlock';
import { StatusBanner } from '../components/ui/StatusBanner';
import { useAppTranslation, type TranslationKey } from '../i18n';
import { apiClient } from '../lib/api';
import { ApiClientError } from '../lib/apiClient';
import { useChatCacheStore } from '../store/chatCacheStore';
import {
  borderWidth,
  getCardElevation,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';

export interface MatchScreenProps {
  readonly user: VerifiedUser;
  readonly onOpenChat?: (matchId: string) => void;
}

const GOAL_KEY_MAP: Record<GoalInterest, TranslationKey> = {
  city_tour: 'profile.goals.cityTour',
  campus: 'profile.goals.campus',
  social: 'profile.goals.social',
  bureaucracy: 'profile.goals.bureaucracy',
  academic: 'profile.goals.academic',
  healthcare_info: 'profile.goals.healthcareInfo',
};

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'EU';
  }
  const first = parts[0]?.charAt(0) ?? '';
  const second =
    parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${second}`.toUpperCase();
}

function formatCountdown(
  expiresAtIso: string,
  nowMs: number,
  t: ReturnType<typeof useAppTranslation>['t'],
): string {
  const diffMs = Math.max(0, new Date(expiresAtIso).getTime() - nowMs);
  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 60) {
    return t('matching.timeRemainingMinutes', { minutes: totalMinutes });
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return t('matching.timeRemainingHours', { days, hours });
}

export function MatchScreen({ user, onOpenChat }: MatchScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();

  const overview = useChatCacheStore((s) => s.overview);
  const setOverview = useChatCacheStore((s) => s.setOverview);
  const [loading, setLoading] = useState(() => overview === null);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rateSheetVisible, setRateSheetVisible] = useState(false);
  const [legalModalVisible, setLegalModalVisible] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadOverview = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else if (useChatCacheStore.getState().overview === null) {
        setLoading(true);
      }
      setErrorMessage(null);
      try {
        const data = await apiClient.getMatchOverview();
        setOverview(data);
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          setErrorMessage(t('common.states.errorUnauthorized'));
        } else if (err instanceof ApiClientError && err.status === 0) {
          setErrorMessage(t('common.states.errorOffline'));
        } else {
          setErrorMessage(t('common.states.errorGeneric'));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [setOverview, t],
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    if (overview?.state !== 'searching') {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => clearInterval(timer);
  }, [overview?.state]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    let cancelled = false;
    const registerNativePush = async () => {
      try {
        const existing = await Notifications.getPermissionsAsync();
        let status = existing.status;
        if (status !== 'granted') {
          const requested = await Notifications.requestPermissionsAsync();
          status = requested.status;
        }
        if (status !== 'granted' || cancelled) {
          return;
        }
        const tokenResponse = await Notifications.getExpoPushTokenAsync();
        if (cancelled || !tokenResponse.data) {
          return;
        }
        const platform = Platform.OS === 'ios' ? 'ios' : 'android';
        await apiClient.registerPushToken({
          expoPushToken: tokenResponse.data,
          platform,
          deviceId: `expo-${platform}-${user.id.slice(0, 8)}`,
        });
      } catch {
        // Best-effort push registration; matching works without notifications.
      }
    };
    void registerNativePush();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const handleRequestMatch = async () => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await apiClient.requestMatch({});
      setOverview(response.overview);
      setNowMs(Date.now());
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 0) {
        setErrorMessage(t('common.states.errorOffline'));
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : t('common.states.errorGeneric'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSearch = async () => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await apiClient.cancelMatchRequest();
      setOverview(response.overview);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t('common.states.errorGeneric'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (
    matchId: string,
    action: 'accept' | 'decline',
  ) => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await apiClient.respondToMatch(matchId, { action });
      setOverview(response.overview);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t('common.states.errorGeneric'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderMatchCard = (match: MatchCard, isMutual: boolean) => {
    const distanceText =
      match.approximateLocation.roundedDistanceKm !== null
        ? t('matching.approximateDistance', {
            km: match.approximateLocation.roundedDistanceKm,
          })
        : null;
    const locationParts = [
      distanceText,
      match.approximateLocation.districtOrCampus ??
        match.approximateLocation.city,
    ].filter((part): part is string => Boolean(part));

    return (
      <View style={styles.cardGroup}>
        <View
          style={[
            styles.card,
            elevation,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.peerHeader}>
            {match.avatarUrl ? (
              <Image
                source={{ uri: match.avatarUrl }}
                accessibilityLabel={match.displayName}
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
                  style={[styles.avatarInitials, { color: theme.primary }]}
                >
                  {getInitials(match.displayName)}
                </Text>
              </View>
            )}

            <View style={styles.peerIdentity}>
              <Text
                numberOfLines={2}
                style={[styles.peerName, { color: theme.textPrimary }]}
              >
                {`${match.displayName} · ${match.universityName}`}
              </Text>
              <Text style={[styles.peerRole, { color: theme.textMuted }]}>
                {match.peerRole === 'local_buddy'
                  ? t('matching.roleLocalBuddy')
                  : t('matching.roleIncoming')}
              </Text>
            </View>
          </View>

          <View style={styles.badgesRow}>
            {match.isStudentVerified ? (
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: theme.sageTint },
                ]}
              >
                <ShieldCheck size={14} strokeWidth={2} color={theme.sage} />
                <Text style={[styles.statusPillText, { color: theme.sage }]}>
                  {t('matching.verifiedStudentBadge')}
                </Text>
              </View>
            ) : null}

            {locationParts.length > 0 ? (
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: theme.amberTint },
                ]}
              >
                <MapPin size={14} strokeWidth={2} color={theme.amber} />
                <Text
                  numberOfLines={1}
                  style={[styles.statusPillText, { color: theme.amber }]}
                >
                  {locationParts.join(' · ')}
                </Text>
              </View>
            ) : null}
          </View>

          <View
            style={[styles.divider, { backgroundColor: theme.border }]}
          />

          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              {t('matching.sharedInterestsLabel')}
            </Text>
            {match.goals.length > 0 ? (
              <View style={styles.chipWrap}>
                {match.goals.map((interest) => (
                  <Chip
                    key={interest}
                    label={t(GOAL_KEY_MAP[interest])}
                  />
                ))}
              </View>
            ) : (
              <Text style={[styles.bodyText, { color: theme.textMuted }]}>
                {t('matching.noSharedInterests')}
              </Text>
            )}
          </View>

          {isMutual ? (
            <StatusBanner
              tone="success"
              message={t('matching.mutualSubtitle')}
            />
          ) : match.status === 'accepted_by_self' ? (
            <StatusBanner
              tone="info"
              message={t('matching.waitingForPeerAccept', {
                name: match.displayName,
              })}
            />
          ) : (
            <Text style={[styles.bodyText, { color: theme.textMuted }]}>
              {t('matching.waitingForYourDecision')}
            </Text>
          )}
        </View>

        {isMutual && onOpenChat ? (
          <View style={styles.mutualActions}>
            <PillButton
              label={t('matching.openChatAction')}
              onPress={() => onOpenChat(match.matchId)}
              testID="match-open-chat-button"
            />
            <PillButton
              label={t('matching.leaveReviewAction')}
              variant="secondary"
              onPress={() => setRateSheetVisible(true)}
              testID="match-leave-review-button"
            />
          </View>
        ) : !isMutual && match.status !== 'accepted_by_self' ? (
          <View style={styles.actionsRow}>
            <View style={styles.actionFlex}>
              <PillButton
                label={t('matching.decline')}
                loadingLabel={t('matching.declining')}
                variant="secondary"
                disabled={submitting}
                onPress={() => void handleDecision(match.matchId, 'decline')}
                testID="match-decline-button"
              />
            </View>
            <View style={styles.actionFlex}>
              <PillButton
                label={t('matching.accept')}
                loadingLabel={t('matching.accepting')}
                loading={submitting}
                onPress={() => void handleDecision(match.matchId, 'accept')}
                testID="match-accept-button"
              />
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadOverview(true)}
            tintColor={theme.primary}
          />
        }
      >
        <View style={styles.frame}>
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.textPrimary }]}
            >
              {t('matching.title')}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {user.role === 'incoming'
                ? t('matching.subtitleIncoming')
                : t('matching.subtitleLocal')}
            </Text>
          </View>

          <HeroCityCard
            city={overview?.targetCity ?? null}
            universityName={overview?.targetUniversityName ?? null}
            role={user.role}
            loadingOverview={loading}
          />

          {errorMessage ? (
            <View style={styles.errorBox}>
              <StatusBanner tone="error" message={errorMessage} />
              <PillButton
                label={t('common.actions.retry')}
                variant="secondary"
                onPress={() => void loadOverview(false)}
              />
            </View>
          ) : null}

          {loading ? (
            <View
              accessibilityLabel={t('matching.loadingLabel')}
              style={[
                styles.card,
                elevation,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <SkeletonBlock widthPercent="45%" height={16} rounded="pill" />
              <SkeletonBlock widthPercent="82%" height={24} rounded="input" />
              <SkeletonBlock widthPercent="100%" height={68} rounded="input" />
              <SkeletonBlock widthPercent="100%" height={50} rounded="pill" />
            </View>
          ) : overview === null ? (
            <View
              style={[
                styles.card,
                elevation,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                {t('matching.emptyTitle')}
              </Text>
              <Text style={[styles.bodyText, { color: theme.textMuted }]}>
                {t('matching.emptyDescription')}
              </Text>
            </View>
          ) : overview.state === 'accepted_mutual' && overview.activeMatch ? (
            renderMatchCard(overview.activeMatch, true)
          ) : overview.state === 'pending_accept' && overview.activeMatch ? (
            renderMatchCard(overview.activeMatch, false)
          ) : overview.state === 'searching' && overview.activeRequest ? (
            <View style={styles.cardGroup}>
              <View
                style={[
                  styles.card,
                  elevation,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View style={styles.cardTopRow}>
                  <View
                    style={[
                      styles.iconBadge,
                      { backgroundColor: theme.primaryTint },
                    ]}
                  >
                    <Clock size={20} strokeWidth={1.75} color={theme.primary} />
                  </View>
                  <View
                    style={[
                      styles.countdownPill,
                      { backgroundColor: theme.primaryTint },
                    ]}
                  >
                    <Text
                      style={[styles.countdownText, { color: theme.primary }]}
                    >
                      {formatCountdown(overview.activeRequest.expiresAt, nowMs, t)}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  {user.role === 'local_buddy'
                    ? t('matching.searchingTitleLocal')
                    : t('matching.searchingTitle')}
                </Text>
                <Text style={[styles.bodyText, { color: theme.textMuted }]}>
                  {user.role === 'local_buddy'
                    ? t('matching.searchingWeeklyLocal')
                    : t('matching.searchingWeekly')}
                </Text>
              </View>

              <PillButton
                label={t('matching.cancelSearch')}
                loadingLabel={t('matching.cancellingSearch')}
                variant="secondary"
                loading={submitting}
                onPress={() => void handleCancelSearch()}
                testID="match-cancel-button"
              />
            </View>
          ) : (
            <View style={styles.cardGroup}>
              <View
                style={[
                  styles.card,
                  elevation,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: theme.primaryTint },
                  ]}
                >
                  <Compass size={22} strokeWidth={1.75} color={theme.primary} />
                </View>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  {user.role === 'local_buddy'
                    ? t('matching.idleTitleLocal')
                    : t('matching.idleTitle')}
                </Text>
                <Text style={[styles.bodyText, { color: theme.textMuted }]}>
                  {user.role === 'local_buddy'
                    ? t('matching.idleDescriptionLocal')
                    : t('matching.idleDescription')}
                </Text>
              </View>

              <PillButton
                label={
                  user.role === 'local_buddy'
                    ? t('matching.requestIncomingStudent')
                    : t('matching.requestBuddy')
                }
                loadingLabel={t('matching.requestingBuddy')}
                loading={submitting}
                onPress={() => void handleRequestMatch()}
                testID="match-request-button"
              />
            </View>
          )}

          <Text style={[styles.privacyNote, { color: theme.textMuted }]}>
            {t('matching.privacyNote')}{' '}
            <Text
              accessibilityRole="link"
              onPress={() => setLegalModalVisible(true)}
              style={[styles.privacyLearnMore, { color: theme.primary }]}
              testID="match-legal-learn-more"
            >
              {t('legal.learnMoreLink')}
            </Text>
          </Text>
        </View>
      </ScrollView>

      <LegalDocumentModal
        visible={legalModalVisible}
        documentType="privacy"
        onClose={() => setLegalModalVisible(false)}
      />

      {overview?.state === 'accepted_mutual' && overview.activeMatch ? (
        <RateBuddySheet
          visible={rateSheetVisible}
          matchId={overview.activeMatch.matchId}
          peerName={overview.activeMatch.displayName}
          onClose={() => setRateSheetVisible(false)}
        />
      ) : null}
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
    gap: spacing[5],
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
  cardGroup: {
    gap: spacing[4],
  },
  card: {
    borderWidth: borderWidth.hairline,
    borderRadius: radius.card,
    padding: spacing[5],
    gap: spacing[4],
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownPill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 5,
  },
  countdownText: {
    ...typography.mono,
    fontSize: 12,
    fontWeight: '600',
  },
  cardTitle: {
    ...typography.h2,
  },
  peerHeader: {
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
  peerIdentity: {
    flex: 1,
    gap: 4,
  },
  peerName: {
    ...typography.h2,
    fontSize: 17,
    lineHeight: 22,
  },
  peerRole: {
    ...typography.bodySmall,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 5,
  },
  statusPillText: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  divider: {
    height: borderWidth.hairline,
    width: '100%',
  },
  sectionBlock: {
    gap: spacing[2],
  },
  sectionLabel: {
    ...typography.caption,
    fontWeight: '600',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  bodyText: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing[3],
  },
  mutualActions: {
    gap: spacing[3],
  },
  actionFlex: {
    flex: 1,
  },
  privacyNote: {
    ...typography.caption,
    textAlign: 'center',
    paddingTop: spacing[1],
  },
  privacyLearnMore: {
    ...typography.caption,
    fontWeight: '600',
  },
});
