import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { Check, Star } from 'lucide-react-native';
import type {
  BuddyRatingTag,
  CreateBuddyRatingResponse,
} from '@erasmus/shared';
import { useAppTranslation, type TranslationKey } from '../../i18n';
import { apiClient } from '../../lib/api';
import { ApiClientError } from '../../lib/apiClient';
import {
  borderWidth,
  getCardElevation,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';
import { Chip } from '../ui/Chip';
import { PillButton } from '../ui/PillButton';
import { StatusBanner } from '../ui/StatusBanner';

export interface RateBuddySheetProps {
  readonly visible: boolean;
  readonly matchId: string;
  readonly peerName: string;
  readonly onClose: () => void;
  readonly onSubmitted?: (rating: CreateBuddyRatingResponse) => void;
}

const COMPLIMENT_TAGS: readonly {
  readonly value: BuddyRatingTag;
  readonly labelKey: TranslationKey;
}[] = [
  { value: 'helpful', labelKey: 'ratings.tags.helpful' },
  { value: 'friendly', labelKey: 'ratings.tags.friendly' },
  { value: 'great_local_tips', labelKey: 'ratings.tags.great_local_tips' },
  { value: 'responsive', labelKey: 'ratings.tags.responsive' },
];

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

export function RateBuddySheet({
  visible,
  matchId,
  peerName,
  onClose,
  onSubmitted,
}: RateBuddySheetProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();

  const [score, setScore] = useState<number>(0);
  const [selectedTags, setSelectedTags] = useState<readonly BuddyRatingTag[]>(
    [],
  );
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (visible) {
      setScore(0);
      setSelectedTags([]);
      setComment('');
      setSubmitting(false);
      setErrorMessage(null);
      setSubmitted(false);
    }
  }, [visible, matchId]);

  const toggleTag = (tag: BuddyRatingTag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const handleSubmit = async () => {
    if (submitting || submitted) {
      return;
    }

    if (score < 1 || score > 5) {
      setErrorMessage(t('ratings.selectScoreError'));
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await apiClient.submitBuddyRating({
        matchId,
        score,
        tags: [...selectedTags],
        comment: comment.trim() || undefined,
      });
      setSubmitted(true);
      onSubmitted?.(response);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setErrorMessage(t('ratings.duplicateError'));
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
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.backdrop}>
          <View
            style={[
              styles.sheet,
              elevation,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View
              style={[styles.handle, { backgroundColor: theme.border }]}
            />

            {submitted ? (
              <View style={styles.successWrap}>
                <View
                  style={[
                    styles.successIconWrap,
                    { backgroundColor: theme.sageTint },
                  ]}
                >
                  <Check size={24} strokeWidth={2} color={theme.sage} />
                </View>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  {t('ratings.successTitle')}
                </Text>
                <Text style={[styles.body, { color: theme.textMuted }]}>
                  {t('ratings.successBody', { name: peerName })}
                </Text>
                <PillButton
                  label={t('common.actions.close')}
                  variant="secondary"
                  onPress={onClose}
                  testID="rate-buddy-done-button"
                />
              </View>
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scrollInner}
              >
                <View style={styles.headerBlock}>
                  <Text style={[styles.title, { color: theme.textPrimary }]}>
                    {t('ratings.title', { name: peerName })}
                  </Text>
                  <Text style={[styles.body, { color: theme.textMuted }]}>
                    {t('ratings.subtitle')}
                  </Text>
                </View>

                {errorMessage ? (
                  <StatusBanner tone="error" message={errorMessage} />
                ) : null}

                <View style={styles.section}>
                  <Text
                    style={[styles.sectionLabel, { color: theme.textMuted }]}
                  >
                    {t('ratings.starsLabel')}
                  </Text>
                  <View style={styles.starsRow}>
                    {STAR_VALUES.map((value) => {
                      const active = value <= score;
                      return (
                        <Pressable
                          key={value}
                          accessibilityRole="button"
                          accessibilityLabel={t('ratings.starAccessibility', {
                            count: value,
                          })}
                          accessibilityState={{
                            selected: active,
                            disabled: submitting,
                          }}
                          disabled={submitting}
                          onPress={() => {
                            setScore(value);
                            setErrorMessage(null);
                          }}
                          testID={`rate-star-${value}`}
                          style={({ pressed }) => [
                            styles.starTap,
                            {
                              backgroundColor: active
                                ? theme.amberTint
                                : theme.surfaceAlt,
                              opacity: submitting ? 0.5 : pressed ? 0.8 : 1,
                            },
                          ]}
                        >
                          <Star
                            size={28}
                            strokeWidth={1.75}
                            color={active ? theme.amber : theme.textMuted}
                            fill={active ? theme.amber : 'transparent'}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.section}>
                  <Text
                    style={[styles.sectionLabel, { color: theme.textMuted }]}
                  >
                    {t('ratings.complimentsLabel')}
                  </Text>
                  <View style={styles.chipsWrap}>
                    {COMPLIMENT_TAGS.map((item) => (
                      <Chip
                        key={item.value}
                        label={t(item.labelKey)}
                        selected={selectedTags.includes(item.value)}
                        disabled={submitting}
                        onPress={() => toggleTag(item.value)}
                        testID={`rate-tag-${item.value}`}
                      />
                    ))}
                  </View>
                </View>

                <View style={styles.section}>
                  <Text
                    style={[styles.sectionLabel, { color: theme.textMuted }]}
                  >
                    {t('ratings.commentLabel')}
                  </Text>
                  <TextInput
                    value={comment}
                    onChangeText={setComment}
                    editable={!submitting}
                    placeholder={t('ratings.commentPlaceholder')}
                    placeholderTextColor={theme.textMuted}
                    multiline
                    maxLength={400}
                    accessibilityLabel={t('ratings.commentLabel')}
                    testID="rate-comment-input"
                    style={[
                      styles.commentInput,
                      {
                        backgroundColor: theme.surfaceAlt,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                </View>

                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('ratings.submitAction')}
                    accessibilityState={{
                      disabled: submitting,
                      busy: submitting,
                    }}
                    disabled={submitting}
                    onPress={() => void handleSubmit()}
                    testID="rate-buddy-submit-button"
                    style={({ pressed }) => [
                      styles.coralPill,
                      {
                        backgroundColor: theme.coral,
                        opacity: submitting ? 0.6 : pressed ? 0.88 : 1,
                      },
                    ]}
                  >
                    {submitting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : null}
                    <Text style={styles.coralPillText}>
                      {submitting
                        ? t('ratings.submittingAction')
                        : t('ratings.submitAction')}
                    </Text>
                  </Pressable>

                  <PillButton
                    label={t('common.actions.cancel')}
                    variant="secondary"
                    disabled={submitting}
                    onPress={onClose}
                  />
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 17, 26, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: spacing[3],
    paddingBottom: spacing[4],
  },
  sheet: {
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
  handle: {
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    alignSelf: 'center',
    marginBottom: spacing[1],
  },
  scrollInner: {
    gap: spacing[4],
  },
  headerBlock: {
    gap: spacing[1],
  },
  title: {
    ...typography.h2,
  },
  body: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  section: {
    gap: spacing[2],
  },
  sectionLabel: {
    ...typography.caption,
    fontWeight: '600',
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
  },
  starTap: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  commentInput: {
    minHeight: 84,
    maxHeight: 140,
    borderWidth: borderWidth.hairline,
    borderRadius: radius.input,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    textAlignVertical: 'top',
    ...typography.bodySmall,
  },
  actions: {
    gap: spacing[2],
    paddingTop: spacing[1],
  },
  coralPill: {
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
  coralPillText: {
    ...typography.bodyMedium,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  successWrap: {
    gap: spacing[3],
  },
  successIconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
