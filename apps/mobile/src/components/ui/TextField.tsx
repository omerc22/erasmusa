import { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useColorScheme,
  View,
} from 'react-native';
import {
  borderWidth,
  getPalette,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';

export interface TextFieldProps
  extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  readonly label: string;
  readonly errorText?: string | null | undefined;
  readonly helperText?: string | null | undefined;
  readonly testID?: string | undefined;
}

export function TextField({
  label,
  errorText,
  helperText,
  editable = true,
  onFocus,
  onBlur,
  testID,
  ...rest
}: TextFieldProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const [focused, setFocused] = useState(false);

  const hasError = typeof errorText === 'string' && errorText.length > 0;
  const activeBorderColor = hasError
    ? theme.coral
    : focused
      ? theme.primary
      : theme.border;

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: theme.textPrimary }]}>{label}</Text>
      <TextInput
        {...rest}
        editable={editable}
        testID={testID}
        placeholderTextColor={theme.textMuted}
        accessibilityLabel={rest.accessibilityLabel ?? label}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            backgroundColor: theme.surfaceAlt,
            borderColor: activeBorderColor,
            borderWidth: focused || hasError ? borderWidth.focus : borderWidth.hairline,
            color: theme.textPrimary,
            opacity: editable ? 1 : 0.6,
          },
        ]}
      />
      {hasError ? (
        <Text
          accessibilityRole="alert"
          style={[styles.error, { color: theme.coral }]}
        >
          {errorText}
        </Text>
      ) : helperText ? (
        <Text style={[styles.helper, { color: theme.textMuted }]}>
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing[2],
    width: '100%',
  },
  label: {
    ...typography.label,
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    minHeight: 50,
    borderRadius: radius.input,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    ...typography.body,
  },
  helper: {
    ...typography.bodySmall,
  },
  error: {
    ...typography.bodySmall,
    fontWeight: '500',
  },
});
