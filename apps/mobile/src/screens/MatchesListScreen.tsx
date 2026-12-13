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
import { ChevronRight, MessageCircle } from 'lucide-react-native';
import { PillButton } from '../components/ui/PillButton';
import { SkeletonBlock } from '../components/ui/SkeletonBlock';
import { StatusBanner } from '../components/ui/StatusBanner';
import { useAppTranslation } from '../i18n';
import { apiClient } from '../lib/api';
import { ApiClientError } from '../lib/apiClient';
import { useChatCacheStore } from '../store/chatCacheStore';
import {
  borderWidth,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';

export interface MatchesListScreenProps {
  readonly onOpenChat: (matchId: string) => void;
  readonly onOpenMatchTab: () => void;
}

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EU';
  const first = parts[0]?.charAt(0) ?? '';
  const second =
    parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${second}`.toUpperCase();
}

function formatShortTime(iso: string | null): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function MatchesListScreen({
  onOpenChat,
  onOpenMatchTab,
}: MatchesListScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();

  const items = useChatCacheStore((s) => s.matchesList);
  const setMatchesList = useChatCacheStore((s) => s.setMatchesList);
  const [loading, setLoading] = useState(() => items.length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadMatches = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else if (useChatCacheStore.getState().matchesList.length === 0) {
        setLoading(true);
      }
      setErrorMessage(null);
      try {
        const res = await apiClient.listMatches();
        setMatchesList(res.matches);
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
    [setMatchesList, t],
  );

  useEffect(() => {
    void loadMatches(false);
  }, [loadMatches]);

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
            onRefresh={() => void loadMatches(true)}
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
              {t('chat.matchesListTitle')}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {t('chat.matchesListSubtitle')}
            </Text>
          </View>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <StatusBanner tone="error" message={errorMessage} />
              <PillButton
                label={t('common.actions.retry')}
                variant="secondary"
                onPress={() => void loadMatches(false)}
              />
            </View>
          ) : null}

          {loading ? (
            <View style={styles.skeletonList}>
              <SkeletonBlock widthPercent="100%" height={64} rounded="input" />
              <SkeletonBlock widthPercent="100%" height={64} rounded="input" />
              <SkeletonBlock widthPercent="100%" height={64} rounded="input" />
            </View>
          ) : items.length === 0 ? (
            <View style={styles.emptyBlock}>
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: theme.surfaceAlt },
                ]}
              >
                <MessageCircle
                  size={24}
                  strokeWidth={1.75}
                  color={theme.textMuted}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                {t('chat.matchesEmptyTitle')}
              </Text>
              <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
                {t('chat.matchesEmptyDescription')}
              </Text>
              <View style={styles.emptyCta}>
                <PillButton
                  label={t('chat.openMatchTab')}
                  onPress={onOpenMatchTab}
                />
              </View>
            </View>
          ) : (
            <View style={styles.list}>
              {items.map((item) => {
                const isMutual = item.match.status === 'accepted_mutual';
                return (
                  <Pressable
                    key={item.match.matchId}
                    accessibilityRole="button"
                    accessibilityLabel={item.match.displayName}
                    onPress={() =>
                      isMutual
                        ? onOpenChat(item.match.matchId)
                        : onOpenMatchTab()
                    }
                    style={({ pressed }) => [
                      styles.row,
                      {
                        borderBottomColor: theme.border,
                        backgroundColor: pressed
                          ? theme.surfaceAlt
                          : 'transparent',
                      },
                    ]}
                  >
                    {item.match.avatarUrl ? (
                      <Image
                        source={{ uri: item.match.avatarUrl }}
                        style={[styles.avatar, { borderColor: theme.border }]}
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
                          {getInitials(item.match.displayName)}
                        </Text>
                      </View>
                    )}

                    <View style={styles.rowCenter}>
                      <View style={styles.rowTopLine}>
                        <Text
                          numberOfLines={1}
                          style={[styles.rowName, { color: theme.textPrimary }]}
                        >
                          {item.match.displayName}
                        </Text>
                        {!isMutual ? (
                          <View
                            style={[
                              styles.statusTag,
                              { backgroundColor: theme.amberTint },
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusTagText,
                                { color: theme.amber },
                              ]}
                            >
                              {t('chat.pendingTag')}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Text
                        numberOfLines={1}
                        style={[styles.rowSub, { color: theme.textMuted }]}
                      >
                        {item.lastMessagePreview ?? item.match.universityName}
                      </Text>
                    </View>

                    <View style={styles.rowRight}>
                      {item.lastMessageAt ? (
                        <Text
                          style={[styles.timeText, { color: theme.textMuted }]}
                        >
                          {formatShortTime(item.lastMessageAt)}
                        </Text>
                      ) : null}
                      {item.unreadCount > 0 ? (
                        <View
                          style={[
                            styles.unreadBadge,
                            { backgroundColor: theme.coral },
                          ]}
                        >
                          <Text style={styles.unreadCountText}>
                            {item.unreadCount}
                          </Text>
                        </View>
                      ) : (
                        <ChevronRight
                          size={18}
                          strokeWidth={1.75}
                          color={theme.textMuted}
                        />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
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
  skeletonList: {
    gap: spacing[3],
  },
  emptyBlock: {
    alignItems: 'center',
    paddingVertical: spacing[8],
    gap: spacing[3],
  },
  emptyIcon: {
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
  },
  emptyCta: {
    width: '100%',
    paddingTop: spacing[3],
  },
  list: {
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[4],
    borderBottomWidth: borderWidth.hairline,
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
  rowCenter: {
    flex: 1,
    gap: 3,
  },
  rowTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  rowName: {
    ...typography.bodyMedium,
    fontWeight: '600',
    flexShrink: 1,
  },
  statusTag: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing[2],
    paddingVertical: 2,
  },
  statusTagText: {
    ...typography.caption,
    fontWeight: '600',
  },
  rowSub: {
    ...typography.bodySmall,
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  timeText: {
    ...typography.mono,
    fontSize: 11,
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadCountText: {
    ...typography.mono,
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
