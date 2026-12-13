import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react-native';
import {
  borderWidth,
  getPalette,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';

export type StatusBannerTone = 'info' | 'success' | 'warning' | 'error';

export interface StatusBannerProps {
  readonly message: string;
  readonly tone: StatusBannerTone;
  readonly testID?: string | undefined;
}

export function StatusBanner({ message, tone, testID }: StatusBannerProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);

  const backgroundColor =
    tone === 'error'
      ? theme.coralTint
      : tone === 'success'
        ? theme.sageTint
        : tone === 'warning'
          ? theme.amberTint
          : theme.primaryTint;

  const accentColor =
    tone === 'error'
      ? theme.coral
      : tone === 'success'
        ? theme.sage
        : tone === 'warning'
          ? theme.amber
          : theme.primary;

  const Icon =
    tone === 'error'
      ? AlertCircle
      : tone === 'success'
        ? CheckCircle2
        : tone === 'warning'
          ? AlertTriangle
          : Info;

  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      testID={testID}
      style={[
        styles.banner,
        {
          backgroundColor,
          borderColor: accentColor,
        },
      ]}
    >
      <Icon size={18} strokeWidth={1.75} color={accentColor} />
      <Text style={[styles.text, { color: theme.textPrimary }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderWidth: borderWidth.hairline,
    borderRadius: radius.banner,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  text: {
    ...typography.bodySmall,
    flex: 1,
    fontWeight: '500',
  },
});
