import { StyleSheet, useColorScheme, View } from 'react-native';
import { getPalette, radius, spacing } from '../../theme/tokens';

export interface SkeletonBlockProps {
  readonly height: number;
  readonly widthPercent?: `${number}%`;
  readonly rounded?: 'input' | 'card' | 'pill';
}

export function SkeletonBlock({
  height,
  widthPercent = '100%',
  rounded = 'input',
}: SkeletonBlockProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);

  const borderRadius =
    rounded === 'pill'
      ? radius.pill
      : rounded === 'card'
        ? radius.card
        : radius.input;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.block,
        {
          height,
          width: widthPercent,
          borderRadius,
          backgroundColor: theme.surfaceAlt,
        },
      ]}
    />
  );
}

export function ScreenLoadingSkeleton() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);

  return (
    <View style={[styles.screen, { backgroundColor: theme.bg }]}>
      <View style={styles.inner}>
        <SkeletonBlock height={18} widthPercent="38%" rounded="pill" />
        <SkeletonBlock height={30} widthPercent="72%" rounded="input" />
        <SkeletonBlock height={120} widthPercent="100%" rounded="card" />
        <SkeletonBlock height={52} widthPercent="100%" rounded="pill" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    overflow: 'hidden',
  },
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[6],
  },
  inner: {
    width: '100%',
    maxWidth: 460,
    gap: spacing[4],
  },
});
