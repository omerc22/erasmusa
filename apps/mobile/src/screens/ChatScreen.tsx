import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  ExternalLink,
  Flag,
  MapPin,
  PhoneCall,
  Send,
  Shield,
  ShieldAlert,
  Star,
  UserX,
} from 'lucide-react-native';
import {
  WsServerEventSchema,
  type ChatMessage,
  type SafetyReportCategory,
  type WsClientEvent,
} from '@erasmus/shared';
import { RateBuddySheet } from '../components/ratings/RateBuddySheet';
import { PillButton } from '../components/ui/PillButton';
import { PrivacyBlurOverlay } from '../components/ui/PrivacyBlurOverlay';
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

export interface ChatScreenProps {
  readonly matchId: string;
  readonly currentUserId: string;
  readonly onBack: () => void;
  readonly onUnmatchedOrBlocked?: () => void;
}

type WsStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
type ActiveSafetySheet = 'none' | 'menu' | 'report' | 'unmatch' | 'sos';

const REPORT_CATEGORY_OPTIONS: readonly {
  readonly value: SafetyReportCategory;
  readonly labelKey: TranslationKey;
}[] = [
  { value: 'harassment', labelKey: 'chat.report.categories.harassment' },
  { value: 'fake_profile', labelKey: 'chat.report.categories.fake_profile' },
  {
    value: 'unsafe_behavior',
    labelKey: 'chat.report.categories.unsafe_behavior',
  },
  { value: 'spam', labelKey: 'chat.report.categories.spam' },
  { value: 'other', labelKey: 'chat.report.categories.other' },
];

const SOS_HOLD_DURATION_MS = 1500;
const SOS_HOLD_TICK_MS = 50;
const SOS_DOUBLE_TAP_WINDOW_MS = 2200;

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatScreen({
  matchId,
  currentUserId,
  onBack,
  onUnmatchedOrBlocked,
}: ChatScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();

  const matchesList = useChatCacheStore((s) => s.matchesList);
  const thread = useChatCacheStore((s) => s.threadsByMatchId[matchId]);
  const setMatchesList = useChatCacheStore((s) => s.setMatchesList);
  const setThreadPage = useChatCacheStore((s) => s.setThreadPage);
  const prependOlderMessages = useChatCacheStore((s) => s.prependOlderMessages);
  const appendMessage = useChatCacheStore((s) => s.appendMessage);
  const purgeBlockedUserAndMatch = useChatCacheStore(
    (s) => s.purgeBlockedUserAndMatch,
  );

  const matchedItem = matchesList.find(
    (item) => item.match.matchId === matchId,
  );
  const peerCard = matchedItem?.match ?? null;
  const messages = thread?.messages ?? [];
  const nextCursor = thread?.nextCursor ?? null;
  const hasMore = thread?.hasMore ?? false;

  const [loading, setLoading] = useState(() => thread === undefined);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [rateSheetVisible, setRateSheetVisible] = useState(false);
  const [activeSheet, setActiveSheet] = useState<ActiveSafetySheet>('none');

  // Report sheet state
  const [reportCategory, setReportCategory] =
    useState<SafetyReportCategory | null>(null);
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSuccess, setReportSuccess] = useState(false);

  // Unmatch & Block state
  const [unmatchSubmitting, setUnmatchSubmitting] = useState(false);
  const [unmatchError, setUnmatchError] = useState<string | null>(null);
  const [unmatchSuccess, setUnmatchSuccess] = useState(false);

  // SOS sheet state
  const [sosIncludeLocation, setSosIncludeLocation] = useState(true);
  const [sosHoldProgress, setSosHoldProgress] = useState(0);
  const [sosDoubleTapArmed, setSosDoubleTapArmed] = useState(false);
  const [sosSubmitting, setSosSubmitting] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);
  const [sosSuccess, setSosSuccess] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const listRef = useRef<FlatList<ChatMessage> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const doubleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sosTriggeredInGestureRef = useRef(false);

  const appendUniqueMessage = useCallback(
    (incoming: ChatMessage) => {
      appendMessage(matchId, incoming);
    },
    [appendMessage, matchId],
  );

  const clearSosTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (doubleTapTimerRef.current !== null) {
      clearTimeout(doubleTapTimerRef.current);
      doubleTapTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearSosTimers();
    };
  }, [clearSosTimers]);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [matchesRes, pageRes] = await Promise.all([
        apiClient.listMatches(),
        apiClient.getMatchMessages(matchId),
      ]);
      setMatchesList(matchesRes.matches);
      setThreadPage(matchId, {
        messages: pageRes.messages,
        nextCursor: pageRes.nextCursor,
        hasMore: pageRes.hasMore,
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 403) {
        setErrorMessage(t('common.states.errorForbidden'));
      } else if (err instanceof ApiClientError && err.status === 0) {
        setErrorMessage(t('common.states.errorOffline'));
      } else {
        setErrorMessage(t('common.states.errorGeneric'));
      }
    } finally {
      setLoading(false);
    }
  }, [matchId, setMatchesList, setThreadPage, t]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const connect = async () => {
      const wsUrl = await apiClient.getChatWebSocketUrl();
      if (!active || wsUrl === null) {
        if (active) {
          setWsStatus('disconnected');
        }
        return;
      }

      setWsStatus(attempts > 0 ? 'reconnecting' : 'connecting');
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (!active) {
          socket.close();
          return;
        }
        attempts = 0;
        setWsStatus('connected');
        const joinFrame: WsClientEvent = { event: 'join_match', matchId };
        socket.send(JSON.stringify(joinFrame));
      };

      socket.onmessage = (event) => {
        if (!active) {
          return;
        }
        try {
          const parsed = WsServerEventSchema.safeParse(
            JSON.parse(String(event.data)),
          );
          if (!parsed.success) {
            return;
          }
          if (
            parsed.data.event === 'new_message' &&
            parsed.data.message.matchId === matchId
          ) {
            appendUniqueMessage(parsed.data.message);
          } else if (parsed.data.event === 'error') {
            setErrorMessage(parsed.data.message);
          }
        } catch {
          // Ignore malformed non-JSON frames.
        }
      };

      socket.onerror = () => {
        if (active) {
          setWsStatus('reconnecting');
        }
      };

      socket.onclose = () => {
        if (!active) {
          return;
        }
        wsRef.current = null;
        if (attempts < 4) {
          attempts += 1;
          setWsStatus('reconnecting');
          reconnectTimer = setTimeout(() => {
            void connect();
          }, attempts * 2000);
        } else {
          setWsStatus('disconnected');
        }
      };
    };

    void connect();

    return () => {
      active = false;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
      }
      if (wsRef.current !== null) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [appendUniqueMessage, matchId]);

  const handleLoadOlder = async () => {
    if (!hasMore || !nextCursor || loadingOlder) {
      return;
    }
    setLoadingOlder(true);
    try {
      const page = await apiClient.getMatchMessages(matchId, nextCursor);
      prependOlderMessages(matchId, {
        messages: page.messages,
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
      });
    } catch {
      setErrorMessage(t('common.states.errorGeneric'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSendText = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending) {
      return;
    }
    setSending(true);
    setErrorMessage(null);
    setDraft('');

    const payload = { messageType: 'text' as const, body: trimmed };
    const socket = wsRef.current;

    try {
      if (socket !== null && socket.readyState === WebSocket.OPEN) {
        const frame: WsClientEvent = {
          event: 'send_message',
          matchId,
          payload,
        };
        socket.send(JSON.stringify(frame));
      } else {
        const res = await apiClient.sendMatchMessage(matchId, payload);
        appendUniqueMessage(res.message);
      }
    } catch (err) {
      setDraft(trimmed);
      setErrorMessage(
        err instanceof Error ? err.message : t('common.states.errorGeneric'),
      );
    } finally {
      setSending(false);
    }
  };

  const handleConfirmShareLocation = async () => {
    setLocationModalVisible(false);
    setSending(true);
    setErrorMessage(null);

    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setErrorMessage(t('chat.shareLocationPermissionDenied'));
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      let label = `${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`;
      try {
        const places = await Location.reverseGeocodeAsync({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        const first = places[0];
        if (first) {
          const parts = [first.district ?? first.street, first.city].filter(
            (p): p is string => Boolean(p && p.trim().length > 0),
          );
          if (parts.length > 0) {
            label = parts.join(', ').slice(0, 160);
          }
        }
      } catch {
        // Reverse geocoding is optional; keep rounded coordinates label.
      }

      const res = await apiClient.sendMatchMessage(matchId, {
        messageType: 'location_share',
        sharedLocationLabel: label,
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        consentConfirmed: true,
        ttlMinutes: 30,
      });
      appendUniqueMessage(res.message);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t('common.states.errorGeneric'),
      );
    } finally {
      setSending(false);
    }
  };

  const handleOpenInMaps = (lat: number, lng: number, label: string) => {
    const encodedLabel = encodeURIComponent(label);
    const url =
      Platform.OS === 'ios'
        ? `https://maps.apple.com/?ll=${lat},${lng}&q=${encodedLabel}`
        : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    void Linking.openURL(url);
  };

  const openReportSheet = () => {
    setReportCategory(null);
    setReportDetails('');
    setReportError(null);
    setReportSuccess(false);
    setActiveSheet('report');
  };

  const openUnmatchSheet = () => {
    setUnmatchError(null);
    setUnmatchSuccess(false);
    setActiveSheet('unmatch');
  };

  const openSosSheet = () => {
    clearSosTimers();
    setSosHoldProgress(0);
    setSosDoubleTapArmed(false);
    setSosError(null);
    setSosSuccess(false);
    setActiveSheet('sos');
  };

  const handleSubmitReport = async () => {
    if (reportCategory === null) {
      setReportError(t('chat.report.selectReasonError'));
      return;
    }

    const peerMessageSender = messages.find(
      (m) => m.senderUserId !== currentUserId,
    )?.senderUserId;
    const reportedUserId = peerCard?.peerUserId ?? peerMessageSender;
    if (!reportedUserId) {
      setReportError(t('common.states.errorGeneric'));
      return;
    }

    setReportSubmitting(true);
    setReportError(null);

    try {
      await apiClient.submitSafetyReport({
        reported_user_id: reportedUserId,
        match_id: matchId,
        category: reportCategory,
        details: reportDetails.trim() || undefined,
      });
      setReportSuccess(true);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 0) {
        setReportError(t('common.states.errorOffline'));
      } else if (err instanceof ApiClientError && err.status === 403) {
        setReportError(t('common.states.errorForbidden'));
      } else {
        setReportError(
          err instanceof Error ? err.message : t('common.states.errorGeneric'),
        );
      }
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleConfirmUnmatchBlock = async () => {
    if (unmatchSubmitting) {
      return;
    }
    setUnmatchSubmitting(true);
    setUnmatchError(null);

    try {
      const res = await apiClient.unmatchAndBlock({
        match_id: matchId,
        blocked_user_id: peerCard?.peerUserId,
      });

      if (wsRef.current !== null) {
        wsRef.current.close();
        wsRef.current = null;
      }

      // Immediately purge the blocked user's profile, match entry, and chat messages
      purgeBlockedUserAndMatch({
        matchId: res.matchId,
        blockedUserId: res.blockedUserId,
      });

      setUnmatchSuccess(true);
      setActiveSheet('none');
      if (onUnmatchedOrBlocked) {
        onUnmatchedOrBlocked();
      } else {
        onBack();
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 0) {
        setUnmatchError(t('common.states.errorOffline'));
      } else if (err instanceof ApiClientError && err.status === 403) {
        setUnmatchError(t('common.states.errorForbidden'));
      } else {
        setUnmatchError(
          err instanceof Error ? err.message : t('common.states.errorGeneric'),
        );
      }
    } finally {
      setUnmatchSubmitting(false);
    }
  };

  const handleCall112 = async () => {
    setSosError(null);
    try {
      await Linking.openURL('tel:112');
    } catch {
      setSosError(t('chat.sos.callUnavailableError'));
    }
  };

  const executeSosAlert = useCallback(async () => {
    if (sosSubmitting || sosSuccess) {
      return;
    }
    clearSosTimers();
    setSosHoldProgress(0);
    setSosDoubleTapArmed(false);
    setSosSubmitting(true);
    setSosError(null);

    let lat: number | undefined;
    let lng: number | undefined;

    if (sosIncludeLocation) {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status === 'granted') {
          const position = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          lat = position.coords.latitude;
          lng = position.coords.longitude;
        }
      } catch {
        // Optional foreground GPS: proceed with SOS alert even if location cannot be read.
      }
    }

    try {
      await apiClient.triggerSosAlert({
        match_id: matchId,
        ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
      });
      setSosSuccess(true);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 0) {
        setSosError(t('common.states.errorOffline'));
      } else if (err instanceof ApiClientError && err.status === 403) {
        setSosError(t('common.states.errorForbidden'));
      } else {
        setSosError(
          err instanceof Error ? err.message : t('common.states.errorGeneric'),
        );
      }
    } finally {
      setSosSubmitting(false);
    }
  }, [clearSosTimers, matchId, sosIncludeLocation, sosSubmitting, sosSuccess, t]);

  const handleSosPressIn = () => {
    if (sosSubmitting || sosSuccess) {
      return;
    }
    sosTriggeredInGestureRef.current = false;
    if (holdTimerRef.current !== null) {
      clearInterval(holdTimerRef.current);
    }
    const startedAt = Date.now();
    holdTimerRef.current = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const pct = Math.min(100, Math.round((elapsed / SOS_HOLD_DURATION_MS) * 100));
      setSosHoldProgress(pct);
      if (elapsed >= SOS_HOLD_DURATION_MS) {
        sosTriggeredInGestureRef.current = true;
        if (holdTimerRef.current !== null) {
          clearInterval(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        void executeSosAlert();
      }
    }, SOS_HOLD_TICK_MS);
  };

  const handleSosPressOut = () => {
    if (holdTimerRef.current !== null) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (!sosTriggeredInGestureRef.current) {
      setSosHoldProgress(0);
    }
  };

  const handleSosPress = () => {
    if (sosSubmitting || sosSuccess || sosTriggeredInGestureRef.current) {
      return;
    }
    if (sosDoubleTapArmed) {
      void executeSosAlert();
      return;
    }
    setSosDoubleTapArmed(true);
    if (doubleTapTimerRef.current !== null) {
      clearTimeout(doubleTapTimerRef.current);
    }
    doubleTapTimerRef.current = setTimeout(() => {
      setSosDoubleTapArmed(false);
      doubleTapTimerRef.current = null;
    }, SOS_DOUBLE_TAP_WINDOW_MS);
  };

  const peerName = peerCard?.displayName ?? t('matching.title');

  const renderMessageItem = ({ item }: { item: ChatMessage }) => {
    const isMine = item.senderUserId === currentUserId;

    if (item.messageType === 'location_share' && item.sharedLocation) {
      const loc = item.sharedLocation;
      return (
        <View
          style={[
            styles.messageRow,
            isMine ? styles.messageRowMine : styles.messageRowPeer,
          ]}
        >
          <View
            style={[
              styles.locationCard,
              elevation,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View
              style={[
                styles.locationPinBadge,
                { backgroundColor: theme.amberTint },
              ]}
            >
              <MapPin size={14} strokeWidth={2} color={theme.amber} />
              <Text style={[styles.locationPinText, { color: theme.amber }]}>
                {t('chat.locationPinLabel')}
              </Text>
            </View>
            <Text style={[styles.locationLabel, { color: theme.textPrimary }]}>
              {loc.label}
            </Text>
            {loc.isExpired ? (
              <Text style={[styles.metaMono, { color: theme.textMuted }]}>
                {t('chat.locationExpired')}
              </Text>
            ) : (
              <>
                <Text style={[styles.metaMono, { color: theme.textMuted }]}>
                  {`${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.openInMaps')}
                  onPress={() => handleOpenInMaps(loc.lat, loc.lng, loc.label)}
                  style={[
                    styles.mapsPill,
                    { backgroundColor: theme.surfaceAlt },
                  ]}
                >
                  <Text
                    style={[styles.mapsPillText, { color: theme.textPrimary }]}
                  >
                    {t('chat.openInMaps')}
                  </Text>
                  <ExternalLink
                    size={14}
                    strokeWidth={1.75}
                    color={theme.textPrimary}
                  />
                </Pressable>
              </>
            )}
            <Text style={[styles.metaMono, { color: theme.textMuted }]}>
              {formatMessageTime(item.createdAt)}
            </Text>
          </View>
        </View>
      );
    }

    return (
      <View
        style={[
          styles.messageRow,
          isMine ? styles.messageRowMine : styles.messageRowPeer,
        ]}
      >
        <View
          style={[
            styles.bubble,
            isMine
              ? { backgroundColor: theme.chatSent }
              : { backgroundColor: theme.surfaceAlt },
          ]}
        >
          <Text
            style={[
              styles.bubbleText,
              { color: isMine ? '#FFFFFF' : theme.textPrimary },
            ]}
          >
            {item.body ?? ''}
          </Text>
          <Text
            style={[
              styles.bubbleTime,
              { color: isMine ? '#DCE9FB' : theme.textMuted },
            ]}
          >
            {formatMessageTime(item.createdAt)}
          </Text>
        </View>
      </View>
    );
  };

  const canSend = !sending && draft.trim().length > 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.outerCenter}>
          <View style={styles.frame}>
            <View
              style={[
                styles.topBar,
                { borderBottomColor: theme.border },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.actions.back')}
                onPress={onBack}
                style={styles.iconBtn}
              >
                <ArrowLeft
                  size={20}
                  strokeWidth={1.75}
                  color={theme.textPrimary}
                />
              </Pressable>

              <View style={styles.topCenter}>
                <Text
                  numberOfLines={1}
                  style={[styles.peerName, { color: theme.textPrimary }]}
                >
                  {peerName}
                </Text>
                {peerCard ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.peerUni, { color: theme.textMuted }]}
                  >
                    {peerCard.universityName}
                  </Text>
                ) : null}
              </View>

              <View style={styles.topRightActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.sosButton')}
                  onPress={openSosSheet}
                  testID="chat-sos-button"
                  style={({ pressed }) => [
                    styles.sosPill,
                    {
                      backgroundColor: theme.coralTint,
                      borderColor: theme.coral,
                      opacity: pressed ? 0.82 : 1,
                    },
                  ]}
                >
                  <ShieldAlert
                    size={15}
                    strokeWidth={2}
                    color={theme.coral}
                  />
                  <Text style={[styles.sosText, { color: theme.coral }]}>
                    {t('chat.sosButton')}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.menuAction')}
                  onPress={() => setActiveSheet('menu')}
                  testID="chat-safety-menu-button"
                  style={styles.iconBtn}
                >
                  <Shield
                    size={19}
                    strokeWidth={1.75}
                    color={theme.textPrimary}
                  />
                </Pressable>
              </View>
            </View>

            <View style={styles.bannersWrap}>
              {wsStatus === 'reconnecting' ? (
                <StatusBanner
                  tone="info"
                  message={t('chat.reconnectingBanner')}
                />
              ) : wsStatus === 'disconnected' ? (
                <StatusBanner
                  tone="warning"
                  message={t('chat.disconnectedBanner')}
                />
              ) : null}

              {errorMessage ? (
                <View style={styles.errorBox}>
                  <StatusBanner tone="error" message={errorMessage} />
                  <PillButton
                    label={t('common.actions.retry')}
                    variant="secondary"
                    onPress={() => void loadInitial()}
                  />
                </View>
              ) : null}
            </View>

            <View style={styles.messagesContainer}>
              {loading ? (
                <View style={styles.skeletonWrap}>
                  <SkeletonBlock widthPercent="58%" height={40} rounded="card" />
                  <SkeletonBlock widthPercent="72%" height={48} rounded="card" />
                  <SkeletonBlock widthPercent="46%" height={38} rounded="card" />
                </View>
              ) : messages.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                    {t('chat.emptyTitle')}
                  </Text>
                  <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
                    {t('chat.emptyDescription')}
                  </Text>
                </View>
              ) : (
                <FlatList
                  ref={listRef}
                  data={[...messages]}
                  keyExtractor={(item) => item.id}
                  renderItem={renderMessageItem}
                  contentContainerStyle={styles.listContent}
                  showsVerticalScrollIndicator={false}
                  onContentSizeChange={() =>
                    listRef.current?.scrollToEnd({ animated: true })
                  }
                  ListHeaderComponent={
                    hasMore ? (
                      <View style={styles.loadOlderWrap}>
                        <PillButton
                          label={t('chat.loadOlderAction')}
                          variant="secondary"
                          loading={loadingOlder}
                          onPress={() => void handleLoadOlder()}
                        />
                      </View>
                    ) : undefined
                  }
                />
              )}
            </View>

            <View style={styles.composerOuter}>
              <View
                style={[
                  styles.composerPill,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.shareLocationAction')}
                  disabled={sending || loading}
                  onPress={() => setLocationModalVisible(true)}
                  testID="chat-share-location-button"
                  style={({ pressed }) => [
                    styles.composerIconBtn,
                    {
                      backgroundColor: theme.surface,
                      opacity: sending || loading ? 0.5 : pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <MapPin size={18} strokeWidth={1.75} color={theme.amber} />
                </Pressable>

                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={t('chat.inputPlaceholder')}
                  placeholderTextColor={theme.textMuted}
                  multiline
                  maxLength={2000}
                  accessibilityLabel={t('chat.inputPlaceholder')}
                  style={[styles.input, { color: theme.textPrimary }]}
                />

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.sendAction')}
                  disabled={!canSend}
                  onPress={() => void handleSendText()}
                  testID="chat-send-button"
                  style={({ pressed }) => [
                    styles.sendCircle,
                    {
                      backgroundColor: canSend ? theme.primary : theme.border,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Send
                    size={17}
                    strokeWidth={2}
                    color={canSend ? theme.onPrimary : theme.textMuted}
                  />
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Voluntary Location Share Consent Modal */}
      <Modal
        visible={locationModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLocationModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              elevation,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.modalIconWrap,
                { backgroundColor: theme.amberTint },
              ]}
            >
              <MapPin size={22} strokeWidth={1.75} color={theme.amber} />
            </View>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              {t('chat.shareLocationModalTitle')}
            </Text>
            <Text style={[styles.modalBody, { color: theme.textMuted }]}>
              {t('chat.shareLocationConsent', { name: peerName })}
            </Text>
            <View style={styles.modalActions}>
              <PillButton
                label={t('chat.shareLocationConfirm')}
                onPress={() => void handleConfirmShareLocation()}
                testID="confirm-location-share-button"
              />
              <PillButton
                label={t('common.actions.cancel')}
                variant="secondary"
                onPress={() => setLocationModalVisible(false)}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Header Safety Bottom Sheet Menu */}
      <Modal
        visible={activeSheet === 'menu'}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveSheet('none')}
      >
        <View style={styles.sheetBackdrop}>
          <View
            style={[
              styles.sheetCard,
              elevation,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              {t('chat.menuTitle')}
            </Text>
            <Text style={[styles.modalBody, { color: theme.textMuted }]}>
              {t('chat.menuSubtitle', { name: peerName })}
            </Text>

            <View style={[styles.hairlineList, { borderTopColor: theme.border }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.leaveReviewAction')}
                onPress={() => {
                  setActiveSheet('none');
                  setRateSheetVisible(true);
                }}
                testID="safety-menu-review-row"
                style={({ pressed }) => [
                  styles.menuRow,
                  {
                    borderBottomColor: theme.border,
                    backgroundColor: pressed ? theme.surfaceAlt : 'transparent',
                  },
                ]}
              >
                <View
                  style={[
                    styles.menuRowIcon,
                    { backgroundColor: theme.amberTint },
                  ]}
                >
                  <Star size={18} strokeWidth={1.75} color={theme.amber} />
                </View>
                <View style={styles.menuRowContent}>
                  <Text
                    style={[styles.menuRowTitle, { color: theme.textPrimary }]}
                  >
                    {t('chat.leaveReviewAction')}
                  </Text>
                  <Text style={[styles.menuRowHint, { color: theme.textMuted }]}>
                    {t('chat.leaveReviewMenuHint', { name: peerName })}
                  </Text>
                </View>
                <ChevronRight
                  size={18}
                  strokeWidth={1.75}
                  color={theme.textMuted}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.sosMenuAction')}
                onPress={openSosSheet}
                testID="safety-menu-sos-row"
                style={({ pressed }) => [
                  styles.menuRow,
                  {
                    borderBottomColor: theme.border,
                    backgroundColor: pressed ? theme.surfaceAlt : 'transparent',
                  },
                ]}
              >
                <View
                  style={[
                    styles.menuRowIcon,
                    { backgroundColor: theme.coralTint },
                  ]}
                >
                  <ShieldAlert size={18} strokeWidth={1.75} color={theme.coral} />
                </View>
                <View style={styles.menuRowContent}>
                  <Text style={[styles.menuRowTitle, { color: theme.coral }]}>
                    {t('chat.sosMenuAction')}
                  </Text>
                  <Text style={[styles.menuRowHint, { color: theme.textMuted }]}>
                    {t('chat.sosMenuHint')}
                  </Text>
                </View>
                <ChevronRight
                  size={18}
                  strokeWidth={1.75}
                  color={theme.textMuted}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.reportAction', { name: peerName })}
                onPress={openReportSheet}
                testID="safety-menu-report-row"
                style={({ pressed }) => [
                  styles.menuRow,
                  {
                    borderBottomColor: theme.border,
                    backgroundColor: pressed ? theme.surfaceAlt : 'transparent',
                  },
                ]}
              >
                <View
                  style={[
                    styles.menuRowIcon,
                    { backgroundColor: theme.surfaceAlt },
                  ]}
                >
                  <Flag size={18} strokeWidth={1.75} color={theme.textPrimary} />
                </View>
                <View style={styles.menuRowContent}>
                  <Text
                    style={[styles.menuRowTitle, { color: theme.textPrimary }]}
                  >
                    {t('chat.reportAction', { name: peerName })}
                  </Text>
                  <Text style={[styles.menuRowHint, { color: theme.textMuted }]}>
                    {t('chat.reportMenuHint')}
                  </Text>
                </View>
                <ChevronRight
                  size={18}
                  strokeWidth={1.75}
                  color={theme.textMuted}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.blockUnmatchAction')}
                onPress={openUnmatchSheet}
                testID="safety-menu-unmatch-row"
                style={({ pressed }) => [
                  styles.menuRow,
                  {
                    borderBottomColor: theme.border,
                    backgroundColor: pressed ? theme.surfaceAlt : 'transparent',
                  },
                ]}
              >
                <View
                  style={[
                    styles.menuRowIcon,
                    { backgroundColor: theme.coralTint },
                  ]}
                >
                  <UserX size={18} strokeWidth={1.75} color={theme.coral} />
                </View>
                <View style={styles.menuRowContent}>
                  <Text style={[styles.menuRowTitle, { color: theme.coral }]}>
                    {t('chat.blockUnmatchAction')}
                  </Text>
                  <Text style={[styles.menuRowHint, { color: theme.textMuted }]}>
                    {t('chat.blockMenuHint')}
                  </Text>
                </View>
                <ChevronRight
                  size={18}
                  strokeWidth={1.75}
                  color={theme.textMuted}
                />
              </Pressable>
            </View>

            <PillButton
              label={t('common.actions.close')}
              variant="secondary"
              onPress={() => setActiveSheet('none')}
            />
          </View>
        </View>
      </Modal>

      {/* Report Bottom Sheet */}
      <Modal
        visible={activeSheet === 'report'}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!reportSubmitting) {
            setActiveSheet('none');
          }
        }}
      >
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.sheetBackdrop}>
            <View
              style={[
                styles.sheetCard,
                elevation,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
              {reportSuccess ? (
                <>
                  <View
                    style={[
                      styles.modalIconWrap,
                      { backgroundColor: theme.sageTint },
                    ]}
                  >
                    <Check size={22} strokeWidth={2} color={theme.sage} />
                  </View>
                  <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                    {t('chat.report.successTitle')}
                  </Text>
                  <Text style={[styles.modalBody, { color: theme.textMuted }]}>
                    {t('chat.report.successBody', { name: peerName })}
                  </Text>
                  <View style={styles.modalActions}>
                    <PillButton
                      label={t('chat.blockUnmatchAction')}
                      variant="danger"
                      onPress={openUnmatchSheet}
                      testID="report-followup-block-button"
                    />
                    <PillButton
                      label={t('common.actions.close')}
                      variant="secondary"
                      onPress={() => setActiveSheet('none')}
                    />
                  </View>
                </>
              ) : (
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.sheetScrollInner}
                >
                  <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                    {t('chat.report.title', { name: peerName })}
                  </Text>
                  <Text style={[styles.modalBody, { color: theme.textMuted }]}>
                    {t('chat.report.subtitle', { name: peerName })}
                  </Text>

                  {reportError ? (
                    <StatusBanner tone="error" message={reportError} />
                  ) : null}

                  <View style={styles.fieldGroup}>
                    <Text
                      style={[styles.sectionLabel, { color: theme.textMuted }]}
                    >
                      {t('chat.report.reasonLabel')}
                    </Text>
                    <View
                      style={[
                        styles.hairlineList,
                        { borderTopColor: theme.border },
                      ]}
                    >
                      {REPORT_CATEGORY_OPTIONS.map((option) => {
                        const selected = reportCategory === option.value;
                        const label = t(option.labelKey);
                        return (
                          <Pressable
                            key={option.value}
                            accessibilityRole="radio"
                            accessibilityLabel={label}
                            accessibilityState={{
                              selected,
                              disabled: reportSubmitting,
                            }}
                            disabled={reportSubmitting}
                            onPress={() => {
                              setReportCategory(option.value);
                              setReportError(null);
                            }}
                            testID={`report-category-${option.value}`}
                            style={({ pressed }) => [
                              styles.reasonRow,
                              {
                                borderBottomColor: theme.border,
                                backgroundColor: selected
                                  ? theme.coralTint
                                  : pressed
                                    ? theme.surfaceAlt
                                    : 'transparent',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.reasonLabel,
                                {
                                  color: selected
                                    ? theme.coral
                                    : theme.textPrimary,
                                },
                              ]}
                            >
                              {label}
                            </Text>
                            <View
                              style={[
                                styles.radioCircle,
                                {
                                  borderColor: selected
                                    ? theme.coral
                                    : theme.border,
                                  backgroundColor: selected
                                    ? theme.coral
                                    : 'transparent',
                                },
                              ]}
                            >
                              {selected ? (
                                <Check
                                  size={13}
                                  strokeWidth={2.5}
                                  color="#FFFFFF"
                                />
                              ) : null}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text
                      style={[styles.sectionLabel, { color: theme.textMuted }]}
                    >
                      {t('chat.report.detailsLabel')}
                    </Text>
                    <TextInput
                      value={reportDetails}
                      onChangeText={setReportDetails}
                      editable={!reportSubmitting}
                      placeholder={t('chat.report.detailsPlaceholder')}
                      placeholderTextColor={theme.textMuted}
                      multiline
                      maxLength={2000}
                      accessibilityLabel={t('chat.report.detailsLabel')}
                      style={[
                        styles.noteInput,
                        {
                          backgroundColor: theme.surfaceAlt,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.modalActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('chat.report.submitAction')}
                      accessibilityState={{
                        disabled: reportSubmitting,
                        busy: reportSubmitting,
                      }}
                      disabled={reportSubmitting}
                      onPress={() => void handleSubmitReport()}
                      testID="report-submit-button"
                      style={({ pressed }) => [
                        styles.coralPrimaryPill,
                        {
                          backgroundColor: theme.coral,
                          opacity: reportSubmitting
                            ? 0.6
                            : pressed
                              ? 0.88
                              : 1,
                        },
                      ]}
                    >
                      {reportSubmitting ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : null}
                      <Text style={styles.coralPrimaryPillText}>
                        {reportSubmitting
                          ? t('chat.report.submittingAction')
                          : t('chat.report.submitAction')}
                      </Text>
                    </Pressable>

                    <PillButton
                      label={t('common.actions.cancel')}
                      variant="secondary"
                      disabled={reportSubmitting}
                      onPress={() => setActiveSheet('none')}
                    />
                  </View>
                </ScrollView>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Unmatch & Block Confirmation Modal */}
      <Modal
        visible={activeSheet === 'unmatch'}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!unmatchSubmitting) {
            setActiveSheet('none');
          }
        }}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              elevation,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.modalIconWrap,
                { backgroundColor: theme.coralTint },
              ]}
            >
              <UserX size={22} strokeWidth={1.75} color={theme.coral} />
            </View>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              {t('chat.unmatchBlock.title', { name: peerName })}
            </Text>
            <Text style={[styles.modalBody, { color: theme.textMuted }]}>
              {t('chat.unmatchBlock.subtitle', { name: peerName })}
            </Text>

            {unmatchError ? (
              <StatusBanner tone="error" message={unmatchError} />
            ) : null}

            {unmatchSuccess ? (
              <StatusBanner
                tone="success"
                message={t('chat.unmatchBlock.successBanner')}
              />
            ) : null}

            <View style={styles.modalActions}>
              <PillButton
                label={t('chat.unmatchBlock.confirmAction')}
                loadingLabel={t('chat.unmatchBlock.confirmingAction')}
                variant="danger"
                loading={unmatchSubmitting}
                onPress={() => void handleConfirmUnmatchBlock()}
                testID="confirm-unmatch-block-button"
              />
              <PillButton
                label={t('common.actions.cancel')}
                variant="secondary"
                disabled={unmatchSubmitting}
                onPress={() => setActiveSheet('none')}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* SOS Safety Sheet */}
      <Modal
        visible={activeSheet === 'sos'}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!sosSubmitting) {
            clearSosTimers();
            setActiveSheet('none');
          }
        }}
      >
        <View style={styles.sheetBackdrop}>
          <View
            style={[
              styles.sheetCard,
              elevation,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <View style={styles.sosHeaderRow}>
              <View
                style={[
                  styles.modalIconWrap,
                  { backgroundColor: theme.coralTint },
                ]}
              >
                <AlertTriangle size={22} strokeWidth={1.75} color={theme.coral} />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                  {t('chat.sos.title')}
                </Text>
              </View>
            </View>

            <Text style={[styles.modalBody, { color: theme.textMuted }]}>
              {t('chat.sos.subtitle')}
            </Text>

            {sosError ? (
              <StatusBanner tone="error" message={sosError} />
            ) : null}

            {/* Primary Emergency Quick-Call 112 */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.sos.call112Action')}
              onPress={() => void handleCall112()}
              testID="sos-call-112-button"
              style={({ pressed }) => [
                styles.call112Button,
                {
                  backgroundColor: theme.coral,
                  opacity: pressed ? 0.88 : 1,
                },
              ]}
            >
              <View style={styles.call112Top}>
                <PhoneCall size={20} strokeWidth={2} color="#FFFFFF" />
                <Text style={styles.call112Title}>
                  {t('chat.sos.call112Action')}
                </Text>
              </View>
              <Text style={styles.call112Hint}>
                {t('chat.sos.call112Hint')}
              </Text>
            </Pressable>

            <View
              style={[styles.divider, { backgroundColor: theme.border }]}
            />

            {sosSuccess ? (
              <View style={styles.sosSuccessBlock}>
                <StatusBanner
                  tone="success"
                  message={t('chat.sos.successTitle')}
                />
                <Text style={[styles.modalBody, { color: theme.textMuted }]}>
                  {t('chat.sos.successBody')}
                </Text>
                <PillButton
                  label={t('common.actions.close')}
                  variant="secondary"
                  onPress={() => setActiveSheet('none')}
                />
              </View>
            ) : (
              <View style={styles.sosTeamBlock}>
                <Text style={[styles.sosTeamTitle, { color: theme.textPrimary }]}>
                  {t('chat.sos.teamSectionTitle')}
                </Text>
                <Text style={[styles.modalBody, { color: theme.textMuted }]}>
                  {t('chat.sos.teamSectionBody')}
                </Text>

                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={t('chat.sos.shareLocationLabel')}
                  accessibilityState={{
                    checked: sosIncludeLocation,
                    disabled: sosSubmitting,
                  }}
                  disabled={sosSubmitting}
                  onPress={() => setSosIncludeLocation((prev) => !prev)}
                  testID="sos-location-toggle"
                  style={({ pressed }) => [
                    styles.sosLocationRow,
                    {
                      borderColor: theme.border,
                      opacity: sosSubmitting ? 0.55 : pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.checkboxBox,
                      {
                        backgroundColor: sosIncludeLocation
                          ? theme.primary
                          : theme.surfaceAlt,
                        borderColor: sosIncludeLocation
                          ? theme.primary
                          : theme.border,
                      },
                    ]}
                  >
                    {sosIncludeLocation ? (
                      <Check
                        size={14}
                        strokeWidth={2.5}
                        color={theme.onPrimary}
                      />
                    ) : null}
                  </View>
                  <View style={styles.flex}>
                    <Text
                      style={[
                        styles.sosLocationLabel,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {t('chat.sos.shareLocationLabel')}
                    </Text>
                    <Text
                      style={[
                        styles.menuRowHint,
                        { color: theme.textMuted },
                      ]}
                    >
                      {t('chat.sos.shareLocationHint')}
                    </Text>
                  </View>
                </Pressable>

                {/* Hold-to-confirm / Double-tap SOS Alert Button */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.sos.holdAction')}
                  accessibilityState={{
                    disabled: sosSubmitting,
                    busy: sosSubmitting,
                  }}
                  disabled={sosSubmitting}
                  onPressIn={handleSosPressIn}
                  onPressOut={handleSosPressOut}
                  onPress={handleSosPress}
                  testID="sos-alert-team-button"
                  style={({ pressed }) => [
                    styles.sosHoldButton,
                    {
                      backgroundColor: sosDoubleTapArmed
                        ? theme.coral
                        : theme.coralTint,
                      borderColor: theme.coral,
                      opacity: sosSubmitting ? 0.65 : pressed ? 0.92 : 1,
                    },
                  ]}
                >
                  {sosHoldProgress > 0 ? (
                    <View
                      style={[
                        styles.sosHoldFill,
                        {
                          width: `${sosHoldProgress}%`,
                          backgroundColor: theme.coral,
                        },
                      ]}
                    />
                  ) : null}
                  <View style={styles.sosHoldInner}>
                    {sosSubmitting ? (
                      <ActivityIndicator
                        size="small"
                        color={sosDoubleTapArmed ? '#FFFFFF' : theme.coral}
                      />
                    ) : (
                      <ShieldAlert
                        size={18}
                        strokeWidth={2}
                        color={
                          sosDoubleTapArmed || sosHoldProgress > 45
                            ? '#FFFFFF'
                            : theme.coral
                        }
                      />
                    )}
                    <Text
                      style={[
                        styles.sosHoldLabel,
                        {
                          color:
                            sosDoubleTapArmed || sosHoldProgress > 45
                              ? '#FFFFFF'
                              : theme.coral,
                        },
                      ]}
                    >
                      {sosSubmitting
                        ? t('chat.sos.sendingAction')
                        : sosHoldProgress > 0
                          ? t('chat.sos.holdingAction', {
                              percent: sosHoldProgress,
                            })
                          : sosDoubleTapArmed
                            ? t('chat.sos.doubleTapPrompt')
                            : t('chat.sos.holdAction')}
                    </Text>
                  </View>
                </Pressable>

                <Text style={[styles.sosHintText, { color: theme.textMuted }]}>
                  {t('chat.sos.tapConfirmHint')}
                </Text>

                <PillButton
                  label={t('common.actions.close')}
                  variant="secondary"
                  disabled={sosSubmitting}
                  onPress={() => {
                    clearSosTimers();
                    setActiveSheet('none');
                  }}
                />
              </View>
            )}
          </View>
        </View>
      </Modal>

      <RateBuddySheet
        visible={rateSheetVisible}
        matchId={matchId}
        peerName={peerName}
        onClose={() => setRateSheetVisible(false)}
      />

      <PrivacyBlurOverlay />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  outerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: borderWidth.hairline,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    gap: spacing[2],
  },
  iconBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: {
    flex: 1,
    gap: 2,
  },
  peerName: {
    ...typography.h3,
  },
  peerUni: {
    ...typography.caption,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
  sosPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: spacing[3],
    paddingVertical: 6,
  },
  sosText: {
    ...typography.mono,
    fontSize: 12,
    fontWeight: '700',
  },
  bannersWrap: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    gap: spacing[2],
  },
  errorBox: {
    gap: spacing[2],
  },
  messagesContainer: {
    flex: 1,
    paddingHorizontal: spacing[4],
  },
  skeletonWrap: {
    gap: spacing[3],
    paddingVertical: spacing[5],
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[6],
    gap: spacing[2],
  },
  emptyTitle: {
    ...typography.h2,
    textAlign: 'center',
  },
  emptyBody: {
    ...typography.bodySmall,
    textAlign: 'center',
  },
  listContent: {
    gap: spacing[3],
    paddingVertical: spacing[4],
  },
  loadOlderWrap: {
    marginBottom: spacing[3],
  },
  messageRow: {
    flexDirection: 'row',
    width: '100%',
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  messageRowPeer: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '82%',
    borderRadius: radius.bubble,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    gap: spacing[1],
  },
  bubbleText: {
    ...typography.body,
  },
  bubbleTime: {
    ...typography.mono,
    fontSize: 10,
    alignSelf: 'flex-end',
  },
  locationCard: {
    maxWidth: '86%',
    borderWidth: borderWidth.hairline,
    borderRadius: radius.card,
    padding: spacing[4],
    gap: spacing[2],
  },
  locationPinBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 4,
  },
  locationPinText: {
    ...typography.caption,
    fontWeight: '700',
  },
  locationLabel: {
    ...typography.bodyMedium,
    fontWeight: '600',
  },
  mapsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    borderRadius: radius.pill,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[4],
    marginTop: spacing[1],
  },
  mapsPillText: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  metaMono: {
    ...typography.mono,
    fontSize: 11,
  },
  composerOuter: {
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: borderWidth.hairline,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
    gap: spacing[2],
  },
  composerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 100,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[2],
    ...typography.body,
  },
  sendCircle: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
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
    maxWidth: 420,
    borderWidth: borderWidth.hairline,
    borderRadius: radius.card,
    padding: spacing[6],
    gap: spacing[4],
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 17, 26, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: spacing[3],
    paddingBottom: spacing[4],
  },
  sheetCard: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    maxHeight: '90%',
    borderWidth: borderWidth.hairline,
    borderRadius: radius.card,
    paddingHorizontal: spacing[5],
    paddingTop: spacing[3],
    paddingBottom: spacing[6],
    gap: spacing[4],
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    alignSelf: 'center',
    marginBottom: spacing[1],
  },
  sheetScrollInner: {
    gap: spacing[4],
  },
  modalIconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    ...typography.h2,
  },
  modalBody: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  modalActions: {
    gap: spacing[2],
  },
  hairlineList: {
    borderTopWidth: borderWidth.hairline,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    minHeight: 60,
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[2],
    borderBottomWidth: borderWidth.hairline,
  },
  menuRowIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRowContent: {
    flex: 1,
    gap: 2,
  },
  menuRowTitle: {
    ...typography.bodyMedium,
    fontWeight: '600',
  },
  menuRowHint: {
    ...typography.caption,
  },
  fieldGroup: {
    gap: spacing[2],
  },
  sectionLabel: {
    ...typography.caption,
    fontWeight: '600',
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
    minHeight: 52,
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[3],
    borderBottomWidth: borderWidth.hairline,
  },
  reasonLabel: {
    ...typography.bodySmall,
    fontWeight: '500',
    flex: 1,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteInput: {
    minHeight: 84,
    maxHeight: 140,
    borderWidth: borderWidth.hairline,
    borderRadius: radius.input,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    textAlignVertical: 'top',
    ...typography.bodySmall,
  },
  coralPrimaryPill: {
    minHeight: 52,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    width: '100%',
  },
  coralPrimaryPillText: {
    ...typography.bodyMedium,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  sosHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  call112Button: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    width: '100%',
  },
  call112Top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  call112Title: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  call112Hint: {
    ...typography.mono,
    fontSize: 11,
    color: '#FCECE8',
  },
  divider: {
    height: borderWidth.hairline,
    width: '100%',
  },
  sosSuccessBlock: {
    gap: spacing[3],
  },
  sosTeamBlock: {
    gap: spacing[3],
  },
  sosTeamTitle: {
    ...typography.h3,
  },
  sosLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[3],
    borderTopWidth: borderWidth.hairline,
    borderBottomWidth: borderWidth.hairline,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosLocationLabel: {
    ...typography.bodySmall,
    fontWeight: '500',
  },
  sosHoldButton: {
    minHeight: 54,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
  },
  sosHoldFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  sosHoldInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[3],
  },
  sosHoldLabel: {
    ...typography.bodyMedium,
    fontWeight: '700',
  },
  sosHintText: {
    ...typography.caption,
    textAlign: 'center',
  },
});
