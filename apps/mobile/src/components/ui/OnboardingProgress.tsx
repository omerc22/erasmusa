import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useAppTranslation } from '../../i18n';
import { getPalette, radius, spacing, typography } from '../../theme/tokens';

export interface OnboardingProgressProps {
  readonly currentStep: number;
  readonly totalSteps?: number;
}

export function OnboardingProgress({
  currentStep,
  totalSteps = 4,
}: OnboardingProgressProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();

  const clampedStep = Math.min(Math.max(currentStep, 1), totalSteps);
  const progressPercent = `${Math.round((clampedStep / totalSteps) * 100)}%` as const;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: totalSteps, now: clampedStep }}
      style={styles.container}
    >
      <View style={[styles.track, { backgroundColor: theme.surfaceAlt }]}>
        <View
          style={[
            styles.fill,
            {
              width: progressPercent,
              backgroundColor: theme.primary,
            },
          ]}
        />
      </View>
      <Text style={[styles.label, { color: theme.textMuted }]}>
        {t('steps.stepOf', { current: clampedStep, total: totalSteps })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing[2],
  },
  track: {
    width: '100%',
    height: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: 3,
    borderRadius: radius.pill,
  },
  label: {
    ...typography.caption,
    fontWeight: '500',
  },
});
