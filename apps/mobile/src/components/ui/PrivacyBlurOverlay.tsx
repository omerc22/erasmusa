import { useEffect, useState } from 'react';
import {
  AppState,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useAppTranslation } from '../../i18n';
import { getPalette, spacing, typography } from '../../theme/tokens';

/**
 * Security privacy curtain for sensitive screens (Studid verification, chat).
 * Obscures screen contents when the app transitions to `inactive` or `background`
 * so app-switcher snapshots never capture verification codes or student PII.
 */
export function PrivacyBlurOverlay() {
  const [appState, setAppState] = useState<string>(
    AppState.currentState ?? 'active',
  );
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppState(nextState);
    });
    return () => {
      subscription.remove();
    };
  }, []);

  if (appState === 'active') {
    return null;
  }

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
      testID="privacy-blur-overlay"
    >
      <BlurView
        intensity={90}
        tint={scheme === 'dark' ? 'dark' : 'light'}
        style={[
          StyleSheet.absoluteFill,
          styles.centered,
          { backgroundColor: theme.bg },
        ]}
      >
        <Text style={[styles.notice, { color: theme.textMuted }]}>
          {t('studidVerify.privacyBlurNotice')}
        </Text>
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[6],
  },
  notice: {
    fontSize: typography.bodySmall.fontSize,
    lineHeight: typography.bodySmall.lineHeight,
    textAlign: 'center',
  },
});
