import { useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { Compass, MessageCircle, User } from 'lucide-react-native';
import { useAppTranslation } from '../../i18n';
import { apiClient } from '../../lib/api';
import {
  borderWidth,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';

type TabKey = 'match' | 'chats' | 'profile';

function resolveActiveTab(pathname: string): TabKey | null {
  if (pathname.includes('/chat/')) {
    return null;
  }
  if (pathname.endsWith('/chats')) {
    return 'chats';
  }
  if (
    pathname.endsWith('/profile') ||
    pathname.includes('/buddy-history') ||
    pathname.includes('/edit-profile') ||
    pathname.includes('/privacy-settings')
  ) {
    return 'profile';
  }
  return 'match';
}

export function BottomTabBar() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useAppTranslation();
  const [hasUnread, setHasUnread] = useState(false);

  const activeTab = resolveActiveTab(pathname);

  useEffect(() => {
    if (activeTab === null) {
      return;
    }
    let cancelled = false;
    const fetchUnread = async () => {
      try {
        const res = await apiClient.listMatches();
        if (!cancelled) {
          setHasUnread(res.matches.some((item) => item.unreadCount > 0));
        }
      } catch {
        // Ignore silent badge refresh failures.
      }
    };
    void fetchUnread();
    return () => {
      cancelled = true;
    };
  }, [activeTab, pathname]);

  if (activeTab === null) {
    return null;
  }

  const tabs: readonly {
    readonly key: TabKey;
    readonly label: string;
    readonly href: '/(tabs)' | '/(tabs)/chats' | '/(tabs)/profile';
    readonly Icon: typeof Compass;
    readonly showDot?: boolean;
  }[] = [
    {
      key: 'match',
      label: t('tabs.match'),
      href: '/(tabs)',
      Icon: Compass,
    },
    {
      key: 'chats',
      label: t('tabs.chats'),
      href: '/(tabs)/chats',
      Icon: MessageCircle,
      showDot: hasUnread,
    },
    {
      key: 'profile',
      label: t('tabs.profile'),
      href: '/(tabs)/profile',
      Icon: User,
    },
  ];

  return (
    <View
      style={[
        styles.outer,
        {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          paddingBottom: Math.max(insets.bottom, spacing[2]),
        },
      ]}
    >
      <View style={styles.inner}>
        {tabs.map(({ key, label, href, Icon, showDot }) => {
          const isActive = activeTab === key;
          const color = isActive ? theme.primary : theme.textMuted;

          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={label}
              testID={`tab-${key}`}
              onPress={() => {
                if (!isActive) {
                  router.replace(href);
                }
              }}
              style={({ pressed }) => [
                styles.tabItem,
                { opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <View style={styles.iconWrap}>
                <Icon
                  size={21}
                  strokeWidth={isActive ? 2.1 : 1.75}
                  color={color}
                />
                {showDot ? (
                  <View
                    style={[
                      styles.unreadDot,
                      {
                        backgroundColor: theme.coral,
                        borderColor: theme.surface,
                      },
                    ]}
                  />
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  {
                    color,
                    fontWeight: isActive ? '600' : '500',
                  },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: '100%',
    borderTopWidth: borderWidth.hairline,
    alignItems: 'center',
    paddingTop: spacing[2],
  },
  inner: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    minHeight: 52,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: layout.minTouchTarget,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: -2,
    right: -5,
    width: 9,
    height: 9,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  tabLabel: {
    ...typography.caption,
    fontSize: 11,
  },
});
