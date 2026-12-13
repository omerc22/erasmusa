import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  Compass,
  FileText,
  GraduationCap,
  ShieldCheck,
} from 'lucide-react-native';
import { useAppTranslation, type TranslationKey } from '../i18n';
import {
  borderWidth,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../theme/tokens';
import { PillButton } from '../components/ui/PillButton';

const SLIDE_DURATION_MS = 6500;
const TICK_MS = 50;
const HOLD_THRESHOLD_MS = 240;

interface SlideItemConfig {
  readonly labelKey: TranslationKey;
  readonly detailKey: TranslationKey;
}

interface GuideSlideConfig {
  readonly id: string;
  readonly kickerKey: TranslationKey;
  readonly titleKey: TranslationKey;
  readonly summaryKey: TranslationKey;
  readonly accent: 'primary' | 'sage' | 'amber' | 'coral';
  readonly Icon: typeof Compass;
  readonly items: readonly [SlideItemConfig, SlideItemConfig, SlideItemConfig];
}

const GUIDE_SLIDES: readonly GuideSlideConfig[] = [
  {
    id: 'what-you-need',
    kickerKey: 'preGuide.slides.whatYouNeed.kicker',
    titleKey: 'preGuide.slides.whatYouNeed.title',
    summaryKey: 'preGuide.slides.whatYouNeed.summary',
    accent: 'primary',
    Icon: Compass,
    items: [
      {
        labelKey: 'preGuide.slides.whatYouNeed.item1Label',
        detailKey: 'preGuide.slides.whatYouNeed.item1Detail',
      },
      {
        labelKey: 'preGuide.slides.whatYouNeed.item2Label',
        detailKey: 'preGuide.slides.whatYouNeed.item2Detail',
      },
      {
        labelKey: 'preGuide.slides.whatYouNeed.item3Label',
        detailKey: 'preGuide.slides.whatYouNeed.item3Detail',
      },
    ],
  },
  {
    id: 'student-verification',
    kickerKey: 'preGuide.slides.studentVerification.kicker',
    titleKey: 'preGuide.slides.studentVerification.title',
    summaryKey: 'preGuide.slides.studentVerification.summary',
    accent: 'sage',
    Icon: GraduationCap,
    items: [
      {
        labelKey: 'preGuide.slides.studentVerification.item1Label',
        detailKey: 'preGuide.slides.studentVerification.item1Detail',
      },
      {
        labelKey: 'preGuide.slides.studentVerification.item2Label',
        detailKey: 'preGuide.slides.studentVerification.item2Detail',
      },
      {
        labelKey: 'preGuide.slides.studentVerification.item3Label',
        detailKey: 'preGuide.slides.studentVerification.item3Detail',
      },
    ],
  },
  {
    id: 'learning-agreement',
    kickerKey: 'preGuide.slides.learningAgreement.kicker',
    titleKey: 'preGuide.slides.learningAgreement.title',
    summaryKey: 'preGuide.slides.learningAgreement.summary',
    accent: 'amber',
    Icon: FileText,
    items: [
      {
        labelKey: 'preGuide.slides.learningAgreement.item1Label',
        detailKey: 'preGuide.slides.learningAgreement.item1Detail',
      },
      {
        labelKey: 'preGuide.slides.learningAgreement.item2Label',
        detailKey: 'preGuide.slides.learningAgreement.item2Detail',
      },
      {
        labelKey: 'preGuide.slides.learningAgreement.item3Label',
        detailKey: 'preGuide.slides.learningAgreement.item3Detail',
      },
    ],
  },
  {
    id: 'privacy-safety',
    kickerKey: 'preGuide.slides.privacySafety.kicker',
    titleKey: 'preGuide.slides.privacySafety.title',
    summaryKey: 'preGuide.slides.privacySafety.summary',
    accent: 'coral',
    Icon: ShieldCheck,
    items: [
      {
        labelKey: 'preGuide.slides.privacySafety.item1Label',
        detailKey: 'preGuide.slides.privacySafety.item1Detail',
      },
      {
        labelKey: 'preGuide.slides.privacySafety.item2Label',
        detailKey: 'preGuide.slides.privacySafety.item2Detail',
      },
      {
        labelKey: 'preGuide.slides.privacySafety.item3Label',
        detailKey: 'preGuide.slides.privacySafety.item3Detail',
      },
    ],
  },
];

export interface PreGuideScreenProps {
  readonly onSkip: () => void;
  readonly onContinueToSignUp: () => void;
  readonly onGoToLogin: () => void;
}

export function PreGuideScreen({
  onSkip,
  onContinueToSignUp,
  onGoToLogin,
}: PreGuideScreenProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);

  const stageWidthRef = useRef(360);
  const pressStartMsRef = useRef(0);
  const elapsedMsRef = useRef(0);

  const totalSlides = GUIDE_SLIDES.length;
  const activeSlide = GUIDE_SLIDES[currentIndex];
  const isLastSlide = currentIndex === totalSlides - 1;

  const goToSlide = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(nextIndex, totalSlides - 1));
      elapsedMsRef.current = 0;
      setProgress(0);
      setCurrentIndex(clamped);
    },
    [totalSlides],
  );

  const handleNext = useCallback(() => {
    if (isLastSlide) {
      onContinueToSignUp();
    } else {
      goToSlide(currentIndex + 1);
    }
  }, [currentIndex, goToSlide, isLastSlide, onContinueToSignUp]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      goToSlide(currentIndex - 1);
    }
  }, [currentIndex, goToSlide]);

  useEffect(() => {
    if (paused || isLastSlide || totalSlides === 0) {
      return undefined;
    }

    const interval = setInterval(() => {
      elapsedMsRef.current += TICK_MS;
      const ratio = Math.min(1, elapsedMsRef.current / SLIDE_DURATION_MS);
      setProgress(ratio);
      if (ratio >= 1) {
        elapsedMsRef.current = 0;
        setProgress(0);
        setCurrentIndex((prev) =>
          prev < totalSlides - 1 ? prev + 1 : prev,
        );
      }
    }, TICK_MS);

    return () => clearInterval(interval);
  }, [isLastSlide, paused, totalSlides]);

  const handleStageLayout = (event: LayoutChangeEvent) => {
    stageWidthRef.current = event.nativeEvent.layout.width;
  };

  const handlePressIn = () => {
    pressStartMsRef.current = Date.now();
    setPaused(true);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    setPaused(false);
    const heldMs = Date.now() - pressStartMsRef.current;
    if (heldMs >= HOLD_THRESHOLD_MS) {
      return;
    }
    const tapX = event.nativeEvent.locationX;
    if (tapX < stageWidthRef.current * 0.35) {
      handlePrev();
    } else if (!isLastSlide) {
      goToSlide(currentIndex + 1);
    }
  };

  if (!activeSlide) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
        <View style={styles.emptyWrap}>
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            {t('preGuide.emptyState')}
          </Text>
          <PillButton
            label={t('preGuide.restartGuide')}
            onPress={() => goToSlide(0)}
          />
        </View>
      </SafeAreaView>
    );
  }

  const accentBg =
    activeSlide.accent === 'sage'
      ? theme.sageTint
      : activeSlide.accent === 'amber'
        ? theme.amberTint
        : activeSlide.accent === 'coral'
          ? theme.coralTint
          : theme.primaryTint;

  const accentColor =
    activeSlide.accent === 'sage'
      ? theme.sage
      : activeSlide.accent === 'amber'
        ? theme.amber
        : activeSlide.accent === 'coral'
          ? theme.coral
          : theme.primary;

  const HeroIcon = activeSlide.Icon;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <View style={styles.outerCenter}>
        <View style={styles.frame}>
          <View style={styles.progressRow}>
            {GUIDE_SLIDES.map((slide, index) => {
              const fillRatio =
                index < currentIndex
                  ? 1
                  : index === currentIndex
                    ? isLastSlide
                      ? 1
                      : progress
                    : 0;
              return (
                <View
                  key={slide.id}
                  style={[
                    styles.progressTrack,
                    { backgroundColor: theme.surfaceAlt },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: theme.primary,
                        width: `${Math.round(fillRatio * 100)}%`,
                      },
                    ]}
                  />
                </View>
              );
            })}
          </View>

          <View style={styles.topHeader}>
            <Text style={[styles.brandWordmark, { color: theme.textPrimary }]}>
              {t('app.name')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('preGuide.skipAccessibility')}
              onPress={onSkip}
              testID="pre-guide-skip"
              style={({ pressed }) => [
                styles.skipPill,
                {
                  backgroundColor: theme.surfaceAlt,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <Text style={[styles.skipText, { color: theme.textPrimary }]}>
                {t('preGuide.skip')}
              </Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.storyScroll}
            contentContainerStyle={styles.storyScrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              onLayout={handleStageLayout}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              style={styles.storyStage}
            >
              <View
                style={[
                  styles.heroBlock,
                  {
                    backgroundColor: accentBg,
                  },
                ]}
              >
                <View
                  style={[
                    styles.heroIconWrap,
                    { backgroundColor: theme.surface },
                  ]}
                >
                  <HeroIcon size={34} strokeWidth={1.75} color={accentColor} />
                </View>

                <View
                  style={[
                    styles.heroPreviewPill,
                    { backgroundColor: theme.surface },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.heroPreviewText, { color: accentColor }]}
                  >
                    {t(activeSlide.kickerKey)}
                  </Text>
                </View>
              </View>

              <View style={styles.headlineBlock}>
                <Text
                  accessibilityRole="header"
                  style={[styles.title, { color: theme.textPrimary }]}
                >
                  {t(activeSlide.titleKey)}
                </Text>
                <Text style={[styles.summary, { color: theme.textMuted }]}>
                  {t(activeSlide.summaryKey)}
                </Text>
              </View>

              <View style={styles.pointsList}>
                {activeSlide.items.map((item, idx) => (
                  <View
                    key={item.labelKey}
                    style={[
                      styles.pointRow,
                      idx < activeSlide.items.length - 1
                        ? {
                            borderBottomWidth: borderWidth.hairline,
                            borderBottomColor: theme.border,
                          }
                        : undefined,
                    ]}
                  >
                    <Text
                      style={[styles.pointTitle, { color: theme.textPrimary }]}
                    >
                      {t(item.labelKey)}
                    </Text>
                    <Text
                      style={[styles.pointDetail, { color: theme.textMuted }]}
                    >
                      {t(item.detailKey)}
                    </Text>
                  </View>
                ))}
              </View>
            </Pressable>
          </ScrollView>

          <View style={styles.footer}>
            <PillButton
              label={
                isLastSlide
                  ? t('preGuide.getStarted')
                  : t('common.actions.next')
              }
              onPress={handleNext}
              testID="pre-guide-primary-cta"
            />
            {currentIndex > 0 && !isLastSlide ? (
              <PillButton
                label={t('common.actions.back')}
                variant="ghost"
                onPress={handlePrev}
              />
            ) : (
              <PillButton
                label={t('preGuide.alreadyHaveAccount')}
                variant="ghost"
                onPress={onGoToLogin}
                testID="pre-guide-login-link"
              />
            )}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  outerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    paddingHorizontal: spacing[6],
    paddingTop: spacing[3],
    paddingBottom: spacing[4],
    gap: spacing[4],
  },
  progressRow: {
    flexDirection: 'row',
    gap: spacing[2],
    width: '100%',
  },
  progressTrack: {
    flex: 1,
    height: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: 3,
    borderRadius: radius.pill,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandWordmark: {
    ...typography.h2,
    letterSpacing: -0.4,
  },
  skipPill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  storyScroll: {
    flex: 1,
  },
  storyScrollContent: {
    flexGrow: 1,
    paddingBottom: spacing[4],
  },
  storyStage: {
    gap: spacing[5],
  },
  heroBlock: {
    width: '100%',
    borderRadius: radius.hero,
    paddingVertical: spacing[8],
    paddingHorizontal: spacing[5],
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[4],
  },
  heroIconWrap: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPreviewPill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
  },
  heroPreviewText: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  headlineBlock: {
    gap: spacing[2],
  },
  title: {
    ...typography.display,
    fontSize: 28,
    lineHeight: 34,
  },
  summary: {
    ...typography.body,
  },
  pointsList: {
    width: '100%',
  },
  pointRow: {
    paddingVertical: spacing[3],
    gap: 4,
  },
  pointTitle: {
    ...typography.bodyMedium,
    fontWeight: '600',
  },
  pointDetail: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  footer: {
    gap: spacing[2],
    paddingTop: spacing[2],
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[6],
    gap: spacing[4],
  },
  emptyText: {
    ...typography.body,
    textAlign: 'center',
  },
});
