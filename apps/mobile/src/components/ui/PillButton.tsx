import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import {
  borderWidth,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';

export type PillButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface PillButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: PillButtonVariant;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly loadingLabel?: string;
  readonly accessibilityLabel?: string;
  readonly testID?: string;
}

export function PillButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  loadingLabel,
  accessibilityLabel,
  testID,
}: PillButtonProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const isDisabled = disabled || loading;

  const backgroundColor =
    variant === 'primary'
      ? theme.primary
      : variant === 'secondary'
        ? theme.surfaceAlt
        : variant === 'danger'
          ? theme.coralTint
          : 'transparent';

  const textColor =
    variant === 'primary'
      ? theme.onPrimary
      : variant === 'danger'
        ? theme.coral
        : variant === 'ghost'
          ? theme.textMuted
          : theme.textPrimary;

  const borderColor =
    variant === 'danger' ? theme.coral : 'transparent';

  const minHeight =
    variant === 'primary'
      ? 52
      : variant === 'secondary' || variant === 'danger'
        ? 50
        : layout.minTouchTarget;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight,
          backgroundColor,
          borderColor,
          borderWidth: variant === 'danger' ? borderWidth.hairline : 0,
          opacity: isDisabled ? 0.52 : pressed ? 0.86 : 1,
        },
      ]}
    >
      <View style={styles.inner}>
        {loading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            variant === 'ghost' ? styles.ghostLabel : styles.label,
            { color: textColor },
          ]}
        >
          {loading && loadingLabel ? loadingLabel : label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[3],
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
  },
  label: {
    ...typography.bodyMedium,
    fontWeight: '600',
  },
  ghostLabel: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
});
