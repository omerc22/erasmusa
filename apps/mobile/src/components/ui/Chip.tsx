import { Pressable, StyleSheet, Text, useColorScheme } from 'react-native';
import {
  borderWidth,
  getPalette,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';

export interface ChipProps {
  readonly label: string;
  readonly selected?: boolean;
  readonly onPress?: () => void;
  readonly disabled?: boolean;
  readonly accessibilityLabel?: string;
  readonly testID?: string;
}

export function Chip({
  label,
  selected = false,
  onPress,
  disabled = false,
  accessibilityLabel,
  testID,
}: ChipProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={onPress ? { selected, disabled } : undefined}
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled || !onPress}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.primaryTint : theme.surfaceAlt,
          borderColor: selected ? theme.primary : 'transparent',
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          { color: selected ? theme.primary : theme.textPrimary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
});
