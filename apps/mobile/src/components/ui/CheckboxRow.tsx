import {
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { Check } from 'lucide-react-native';
import {
  borderWidth,
  getPalette,
  layout,
  spacing,
  typography,
} from '../../theme/tokens';

export interface CheckboxRowProps {
  readonly checked: boolean;
  readonly onToggle: () => void;
  readonly label: string;
  readonly tagText: string;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly error?: string | undefined;
  readonly actionLabel?: string;
  readonly onActionPress?: () => void;
  readonly testID?: string;
}

export function CheckboxRow({
  checked,
  onToggle,
  label,
  tagText,
  required = false,
  disabled = false,
  error,
  actionLabel,
  onActionPress,
  testID,
}: CheckboxRowProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const hasError = typeof error === 'string' && error.length > 0;

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={onToggle}
        testID={testID}
        style={({ pressed }) => [
          styles.row,
          {
            opacity: disabled ? 0.55 : pressed ? 0.78 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.checkbox,
            {
              backgroundColor: checked ? theme.primary : theme.surfaceAlt,
              borderColor: hasError
                ? theme.coral
                : checked
                  ? theme.primary
                  : theme.border,
            },
          ]}
        >
          {checked ? (
            <Check size={14} strokeWidth={2.5} color={theme.onPrimary} />
          ) : null}
        </View>

        <View style={styles.content}>
          <Text style={[styles.label, { color: theme.textPrimary }]}>
            {label}
          </Text>
          <View style={styles.metaRow}>
            <Text
              style={[
                styles.tag,
                { color: required ? theme.primary : theme.textMuted },
              ]}
            >
              {tagText}
            </Text>
            {actionLabel && onActionPress ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={actionLabel}
                onPress={onActionPress}
                hitSlop={8}
              >
                <Text style={[styles.actionLink, { color: theme.primary }]}>
                  {actionLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Pressable>

      {hasError ? (
        <Text
          accessibilityRole="alert"
          style={[styles.error, { color: theme.coral }]}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing[1],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
    minHeight: layout.minTouchTarget,
    paddingVertical: spacing[3],
  },
  checkbox: {
    width: 22,
    height: 22,
    marginTop: 1,
    borderRadius: 6,
    borderWidth: borderWidth.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    gap: spacing[1],
  },
  label: {
    ...typography.bodySmall,
    fontSize: 14,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  tag: {
    ...typography.caption,
    fontWeight: '600',
  },
  actionLink: {
    ...typography.caption,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  error: {
    ...typography.bodySmall,
    paddingLeft: 34,
    fontWeight: '500',
  },
});
