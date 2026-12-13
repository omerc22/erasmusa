import { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, Award, Star } from 'lucide-react-native';
import type {
  BuddyRatingTag,
  MatchHistoryItem,
  ProfileStatsResponse,
} from '@erasmus/shared';
import { RateBuddySheet } from '../components/ratings/RateBuddySheet';
import { Chip } from '../components/ui/Chip';
import { PillButton } from '../components/ui/PillButton';
import { SkeletonBlock } from '../components/ui/SkeletonBlock';
import { StatusBanner } from '../components/ui/StatusBanner';
import { useAppTranslation, type TranslationKey } from '../i18n';
import { apiClient } from '../lib/api';
import { ApiClientError } from '../lib/apiClient';
import {
  borderWidth,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';

export interface BuddyHistoryScreenProps {
  readonly onBack: () => void;
}

const TAG_KEY_MAP: Record<BuddyRatingTag, TranslationKey> = {
  helpful: 'ratings.tags.helpful',
  friendly: 'ratings.tags.friendly',
  great_local_tips: 'ratings.tags.great_local_tips',
  responsive: 'ratings.tags.responsive',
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

function formatMonthYear(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

export function BuddyHistoryScreen({ onBack }: BuddyHistoryScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();

  const [items, setItems] = useState<readonly MatchHistoryItem[]>([]);
  const [stats, setStats] = useState<ProfileStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [ratingTarget, setRatingTarget] = useState<MatchHistoryItem | null>(
    null,
  );

  const loadHistory = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);

      try {
        const [historyRes, statsRes] = await Promise.all([
          apiClient.getMatchHistory(),
          apiClient.getProfileStats(),
        ]);
        setItems(historyRes.matches);
        setStats(statsRes);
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
    [t],
  );

  useEffect(() => {
    void loadHistory(false);
  }, [loadHistory]);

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
            onRefresh={() => void loadHistory(true)}
            tintColor={theme.primary}
          />
        }
      >
        <View style={styles.frame}>
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.actions.back')}
              onPress={onBack}
              testID="buddy-history-back-button"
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
              {t('history.title')}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {t('history.subtitle')}
            </Text>
          </View>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <StatusBanner tone="error" message={errorMessage} />
              <PillButton
                label={t('common.actions.retry')}
                variant="secondary"
                onPress={() => void loadHistory(false)}
              />
            </View>
          ) : null}

          {loading ? (
            <View
              accessibilityLabel={t('history.loadingLabel')}
              style={styles.skeletonWrap}
            >
              <View style={styles.statsSkeletonRow}>
                <View style={styles.flex}>
                  <SkeletonBlock widthPercent="100%" height={64} rounded="input" />
                </View>
                <View style={styles.flex}>
                  <SkeletonBlock widthPercent="100%" height={64} rounded="input" />
                </View>
              </View>
              <SkeletonBlock widthPercent="100%" height={84} rounded="input" />
              <SkeletonBlock widthPercent="100%" height={84} rounded="input" />
              <SkeletonBlock widthPercent="100%" height={84} rounded="input" />
            </View>
          ) : (
            <>
              {/* Midas-clean top summary row */}
              <View
                style={[
                  styles.summaryStrip,
                  {
                    borderTopColor: theme.border,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                <View style={styles.summaryMetric}>
                  <Text
                    style={[styles.summaryLabel, { color: theme.textMuted }]}
                  >
                    {t('history.studentsHelpedLabel')}
                  </Text>
                  <Text
                    style={[styles.summaryValue, { color: theme.textPrimary }]}
                    testID="buddy-history-students-helped"
                  >
                    {String(stats?.studentsHelpedCount ?? 0)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.summaryVerticalDivider,
                    { backgroundColor: theme.border },
                  ]}
                />

                <View style={styles.summaryMetric}>
                  <Text
                    style={[styles.summaryLabel, { color: theme.textMuted }]}
                  >
                    {t('history.averageRatingLabel')}
                  </Text>
                  {stats && stats.averageRating !== null ? (
                    <View style={styles.ratingValueRow}>
                      <Star
                        size={20}
                        strokeWidth={1.75}
                        color={theme.amber}
                        fill={theme.amber}
                      />
                      <Text
                        style={[
                          styles.summaryValue,
                          { color: theme.textPrimary },
                        ]}
                        testID="buddy-history-average-rating"
                      >
                        {stats.averageRating.toFixed(1)}
                      </Text>
                      <Text
                        style={[
                          styles.ratingsCountText,
                          { color: theme.textMuted },
                        ]}
                      >
                        {t('history.ratingsCount', {
                          count: stats.ratingsCount,
                        })}
                      </Text>
                    </View>
                  ) : (
                    <Text
                      style={[
                        styles.noRatingText,
                        { color: theme.textMuted },
                      ]}
                      testID="buddy-history-average-rating"
                    >
                      {t('history.noRatingsYet')}
                    </Text>
                  )}
                </View>
              </View>

              {items.length === 0 ? (
                <View style={styles.emptyBlock}>
                  <View
                    style={[
                      styles.emptyIconWrap,
                      { backgroundColor: theme.surfaceAlt },
                    ]}
                  >
                    <Award
                      size={24}
                      strokeWidth={1.75}
                      color={theme.textMuted}
                    />
                  </View>
                  <Text
                    style={[styles.emptyTitle, { color: theme.textPrimary }]}
                  >
                    {t('history.emptyTitle')}
                  </Text>
                  <Text
                    style={[styles.emptyBody, { color: theme.textMuted }]}
                  >
                    {t('history.emptyDescription')}
                  </Text>
                </View>
              ) : (
                <View style={styles.listSection}>
                  <Text
                    style={[styles.sectionLabel, { color: theme.textMuted }]}
                  >
                    {t('history.sectionTitle')}
                  </Text>
                  <View style={styles.list}>
                    {items.map((item) => {
                      const monthYear =
                        formatMonthYear(item.matchedAt) || item.semesterLabel;
                      const rating = item.receivedRating;
                      return (
                        <View
                          key={item.matchId}
                          style={[
                            styles.historyRow,
                            { borderBottomColor: theme.border },
                          ]}
                        >
                          <View style={styles.rowHeader}>
                            {item.avatarUrl ? (
                              <Image
                                source={{ uri: item.avatarUrl }}
                                accessibilityLabel={item.displayName}
                                style={[
                                  styles.avatar,
                                  { borderColor: theme.border },
                                ]}
                              />
                            ) : (
                              <View
                                style={[
                                  styles.avatarFallback,
                                  { backgroundColor: theme.primaryTint },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.avatarInitials,
                                    { color: theme.primary },
                                  ]}
                                >
                                  {getInitials(item.displayName)}
                                </Text>
                              </View>
                            )}

                            <View style={styles.rowMeta}>
                              <View style={styles.rowTitleLine}>
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    styles.peerName,
                                    { color: theme.textPrimary },
                                  ]}
                                >
                                  {item.displayName}
                                </Text>
                                <Text
                                  style={[
                                    styles.dateMono,
                                    { color: theme.textMuted },
                                  ]}
                                >
                                  {monthYear}
                                </Text>
                              </View>

                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.uniText,
                                  { color: theme.textMuted },
                                ]}
                              >
                                {item.homeUniversityName}
                              </Text>
                            </View>
                          </View>

                          {rating ? (
                            <View style={styles.ratingDetailBlock}>
                              <View style={styles.ratingScoreLine}>
                                <View
                                  style={[
                                    styles.scoreBadge,
                                    { backgroundColor: theme.amberTint },
                                  ]}
                                >
                                  <Star
                                    size={13}
                                    strokeWidth={2}
                                    color={theme.amber}
                                    fill={theme.amber}
                                  />
                                  <Text
                                    style={[
                                      styles.scoreBadgeText,
                                      { color: theme.amber },
                                    ]}
                                  >
                                    {rating.score.toFixed(1)}
                                  </Text>
                                </View>
                                <Text
                                  style={[
                                    styles.statusCaption,
                                    { color: theme.textMuted },
                                  ]}
                                >
                                  {item.status === 'active'
                                    ? t('history.activeStatusTag')
                                    : t('history.completedStatusTag')}
                                </Text>
                              </View>

                              {rating.tags.length > 0 ? (
                                <View style={styles.tagsWrap}>
                                  {rating.tags.map((tag) => (
                                    <Chip
                                      key={tag}
                                      label={t(TAG_KEY_MAP[tag])}
                                    />
                                  ))}
                                </View>
                              ) : null}

                              {rating.comment ? (
                                <Text
                                  style={[
                                    styles.commentText,
                                    { color: theme.textPrimary },
                                  ]}
                                >
                                  {rating.comment}
                                </Text>
                              ) : null}
                            </View>
                          ) : (
                            <View style={styles.unratedRowFooter}>
                              <Text
                                style={[
                                  styles.statusCaption,
                                  { color: theme.textMuted },
                                ]}
                              >
                                {item.givenRating
                                  ? t('history.reviewedByYou', {
                                      score: item.givenRating.score,
                                    })
                                  : t('history.awaitingReview')}
                              </Text>
                              {item.canRate ? (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={t(
                                    'history.leaveReviewAction',
                                  )}
                                  onPress={() => setRatingTarget(item)}
                                  testID={`history-rate-button-${item.matchId}`}
                                  style={({ pressed }) => [
                                    styles.inlineReviewPill,
                                    {
                                      backgroundColor: theme.surfaceAlt,
                                      opacity: pressed ? 0.8 : 1,
                                    },
                                  ]}
                                >
                                  <Star
                                    size={13}
                                    strokeWidth={1.75}
                                    color={theme.amber}
                                  />
                                  <Text
                                    style={[
                                      styles.inlineReviewText,
                                      { color: theme.textPrimary },
                                    ]}
                                  >
                                    {t('history.leaveReviewAction')}
                                  </Text>
                                </Pressable>
                              ) : null}
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>

      {ratingTarget ? (
        <RateBuddySheet
          visible={true}
          matchId={ratingTarget.matchId}
          peerName={ratingTarget.displayName}
          onClose={() => setRatingTarget(null)}
          onSubmitted={() => {
            void loadHistory(true);
          }}
        />
      ) : null}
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
  statsSkeletonRow: {
    flexDirection: 'row',
    gap: spacing[3],
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: borderWidth.hairline,
    borderBottomWidth: borderWidth.hairline,
    paddingVertical: spacing[5],
    gap: spacing[4],
  },
  summaryMetric: {
    flex: 1,
    gap: spacing[1],
  },
  summaryVerticalDivider: {
    width: borderWidth.hairline,
    alignSelf: 'stretch',
  },
  summaryLabel: {
    ...typography.caption,
    fontWeight: '600',
  },
  summaryValue: {
    ...typography.display,
    fontSize: 26,
    lineHeight: 32,
    fontVariant: ['tabular-nums'],
  },
  ratingValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing[2],
    flexWrap: 'wrap',
  },
  ratingsCountText: {
    ...typography.caption,
  },
  noRatingText: {
    ...typography.bodySmall,
    fontWeight: '500',
    paddingTop: spacing[1],
  },
  emptyBlock: {
    alignItems: 'center',
    paddingVertical: spacing[8],
    gap: spacing[3],
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[1],
  },
  emptyTitle: {
    ...typography.h2,
    textAlign: 'center',
  },
  emptyBody: {
    ...typography.bodySmall,
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 20,
  },
  listSection: {
    gap: spacing[2],
  },
  sectionLabel: {
    ...typography.caption,
    fontWeight: '600',
  },
  list: {
    width: '100%',
  },
  historyRow: {
    paddingVertical: spacing[4],
    borderBottomWidth: borderWidth.hairline,
    gap: spacing[3],
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    ...typography.bodyMedium,
    fontWeight: '700',
  },
  rowMeta: {
    flex: 1,
    gap: 3,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
  },
  peerName: {
    ...typography.bodyMedium,
    fontWeight: '600',
    flexShrink: 1,
  },
  dateMono: {
    ...typography.mono,
    fontSize: 11,
  },
  uniText: {
    ...typography.bodySmall,
  },
  ratingDetailBlock: {
    gap: spacing[2],
    paddingLeft: 60,
  },
  ratingScoreLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  scoreBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[2],
    paddingVertical: 3,
  },
  scoreBadgeText: {
    ...typography.mono,
    fontSize: 12,
    fontWeight: '700',
  },
  statusCaption: {
    ...typography.caption,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  commentText: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  unratedRowFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
    paddingLeft: 60,
  },
  inlineReviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 6,
  },
  inlineReviewText: {
    ...typography.caption,
    fontWeight: '600',
  },
});
