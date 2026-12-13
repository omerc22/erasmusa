import { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ChevronDown, Search, X } from 'lucide-react-native';
import { useAppTranslation } from '../../i18n';
import {
  borderWidth,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';

export interface CountryDialOption {
  readonly iso: string;
  readonly name: string;
  readonly dialCode: string;
}

export const COUNTRY_DIAL_OPTIONS: readonly CountryDialOption[] = [
  { iso: 'TR', name: 'Turkey', dialCode: '+90' },
  { iso: 'DE', name: 'Germany', dialCode: '+49' },
  { iso: 'PL', name: 'Poland', dialCode: '+48' },
  { iso: 'ES', name: 'Spain', dialCode: '+34' },
  { iso: 'IT', name: 'Italy', dialCode: '+39' },
  { iso: 'FR', name: 'France', dialCode: '+33' },
  { iso: 'NL', name: 'Netherlands', dialCode: '+31' },
  { iso: 'PT', name: 'Portugal', dialCode: '+351' },
  { iso: 'BE', name: 'Belgium', dialCode: '+32' },
  { iso: 'AT', name: 'Austria', dialCode: '+43' },
  { iso: 'CZ', name: 'Czechia', dialCode: '+420' },
  { iso: 'SE', name: 'Sweden', dialCode: '+46' },
  { iso: 'DK', name: 'Denmark', dialCode: '+45' },
  { iso: 'FI', name: 'Finland', dialCode: '+358' },
  { iso: 'NO', name: 'Norway', dialCode: '+47' },
  { iso: 'IE', name: 'Ireland', dialCode: '+353' },
  { iso: 'GR', name: 'Greece', dialCode: '+30' },
  { iso: 'HU', name: 'Hungary', dialCode: '+36' },
  { iso: 'RO', name: 'Romania', dialCode: '+40' },
  { iso: 'BG', name: 'Bulgaria', dialCode: '+359' },
  { iso: 'HR', name: 'Croatia', dialCode: '+385' },
  { iso: 'SK', name: 'Slovakia', dialCode: '+421' },
  { iso: 'SI', name: 'Slovenia', dialCode: '+386' },
  { iso: 'LT', name: 'Lithuania', dialCode: '+370' },
  { iso: 'LV', name: 'Latvia', dialCode: '+371' },
  { iso: 'EE', name: 'Estonia', dialCode: '+372' },
  { iso: 'CY', name: 'Cyprus', dialCode: '+357' },
  { iso: 'MT', name: 'Malta', dialCode: '+356' },
  { iso: 'LU', name: 'Luxembourg', dialCode: '+352' },
  { iso: 'IS', name: 'Iceland', dialCode: '+354' },
  { iso: 'CH', name: 'Switzerland', dialCode: '+41' },
  { iso: 'GB', name: 'United Kingdom', dialCode: '+44' },
  { iso: 'RS', name: 'Serbia', dialCode: '+381' },
  { iso: 'MK', name: 'North Macedonia', dialCode: '+389' },
  { iso: 'US', name: 'United States', dialCode: '+1' },
  { iso: 'CA', name: 'Canada', dialCode: '+1' },
  { iso: 'AU', name: 'Australia', dialCode: '+61' },
  { iso: 'JP', name: 'Japan', dialCode: '+81' },
  { iso: 'KR', name: 'South Korea', dialCode: '+82' },
  { iso: 'BR', name: 'Brazil', dialCode: '+55' },
  { iso: 'MX', name: 'Mexico', dialCode: '+52' },
  { iso: 'IN', name: 'India', dialCode: '+91' },
];

const DEFAULT_COUNTRY: CountryDialOption = COUNTRY_DIAL_OPTIONS[0] ?? {
  iso: 'TR',
  name: 'Turkey',
  dialCode: '+90',
};

export function formatNationalDigits(digits: string): string {
  const clean = digits.replace(/\D/g, '').slice(0, 14);
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  if (clean.length <= 8) {
    return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  }
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6, 8)} ${clean.slice(8)}`;
}

function splitE164Value(raw: string): {
  readonly country: CountryDialOption;
  readonly nationalDigits: string;
} {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('+')) {
    return {
      country: DEFAULT_COUNTRY,
      nationalDigits: trimmed.replace(/\D/g, ''),
    };
  }

  const sortedByLength = [...COUNTRY_DIAL_OPTIONS].sort(
    (a, b) => b.dialCode.length - a.dialCode.length,
  );
  for (const option of sortedByLength) {
    if (trimmed.startsWith(option.dialCode)) {
      return {
        country: option,
        nationalDigits: trimmed.slice(option.dialCode.length).replace(/\D/g, ''),
      };
    }
  }

  return {
    country: DEFAULT_COUNTRY,
    nationalDigits: trimmed.replace(/\D/g, ''),
  };
}

export interface PhoneInputProps {
  readonly label: string;
  readonly value: string;
  readonly onChangeValue: (e164Value: string) => void;
  readonly placeholder?: string | undefined;
  readonly errorText?: string | null | undefined;
  readonly helperText?: string | null | undefined;
  readonly disabled?: boolean | undefined;
  readonly testID?: string | undefined;
}

export function PhoneInput({
  label,
  value,
  onChangeValue,
  placeholder,
  errorText,
  helperText,
  disabled = false,
  testID,
}: PhoneInputProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();

  const initial = useMemo(() => splitE164Value(value), [value]);
  const [selectedCountry, setSelectedCountry] = useState<CountryDialOption>(
    initial.country,
  );
  const [focused, setFocused] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const nationalDigits = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith(selectedCountry.dialCode)) {
      return trimmed.slice(selectedCountry.dialCode.length).replace(/\D/g, '');
    }
    return splitE164Value(trimmed).nationalDigits;
  }, [selectedCountry.dialCode, value]);

  const filteredCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return COUNTRY_DIAL_OPTIONS;
    return COUNTRY_DIAL_OPTIONS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q) ||
        c.dialCode.includes(q),
    );
  }, [searchQuery]);

  const handleDigitsChange = (rawText: string) => {
    const digits = rawText.replace(/\D/g, '').replace(/^0+/, '').slice(0, 14);
    if (digits.length === 0) {
      onChangeValue('');
      return;
    }
    onChangeValue(`${selectedCountry.dialCode}${digits}`);
  };

  const handleSelectCountry = (country: CountryDialOption) => {
    setSelectedCountry(country);
    setPickerOpen(false);
    setSearchQuery('');
    if (nationalDigits.length > 0) {
      onChangeValue(`${country.dialCode}${nationalDigits}`);
    }
  };

  const hasError = typeof errorText === 'string' && errorText.length > 0;
  const activeBorderColor = hasError
    ? theme.coral
    : focused
      ? theme.primary
      : theme.border;

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: theme.textPrimary }]}>{label}</Text>
      <View
        style={[
          styles.fieldRow,
          {
            backgroundColor: theme.surfaceAlt,
            borderColor: activeBorderColor,
            borderWidth:
              focused || hasError ? borderWidth.focus : borderWidth.hairline,
            opacity: disabled ? 0.6 : 1,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('phoneInput.selectCountry')}
          disabled={disabled}
          onPress={() => setPickerOpen(true)}
          testID={testID ? `${testID}-country` : undefined}
          style={({ pressed }) => [
            styles.countryButton,
            {
              borderRightColor: theme.border,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text style={[styles.countryCodeText, { color: theme.textPrimary }]}>
            {`${selectedCountry.iso} ${selectedCountry.dialCode}`}
          </Text>
          <ChevronDown size={16} strokeWidth={1.75} color={theme.textMuted} />
        </Pressable>

        <TextInput
          value={formatNationalDigits(nationalDigits)}
          onChangeText={handleDigitsChange}
          placeholder={placeholder}
          placeholderTextColor={theme.textMuted}
          keyboardType="phone-pad"
          editable={!disabled}
          accessibilityLabel={label}
          testID={testID}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.numberInput, { color: theme.textPrimary }]}
        />
      </View>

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

      <Modal
        visible={pickerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPickerOpen(false)}
      >
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: theme.bg }]}>
          <View style={styles.modalCenter}>
            <View style={styles.modalFrame}>
              <View
                style={[
                  styles.modalHeader,
                  { borderBottomColor: theme.border },
                ]}
              >
                <Text
                  accessibilityRole="header"
                  style={[styles.modalTitle, { color: theme.textPrimary }]}
                >
                  {t('phoneInput.selectCountry')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('common.actions.close')}
                  onPress={() => setPickerOpen(false)}
                  style={styles.closeBtn}
                >
                  <X size={20} strokeWidth={1.75} color={theme.textPrimary} />
                </Pressable>
              </View>

              <View
                style={[
                  styles.searchBox,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Search size={18} strokeWidth={1.75} color={theme.textMuted} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder={t('phoneInput.searchPlaceholder')}
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.searchInput, { color: theme.textPrimary }]}
                />
              </View>

              <FlatList
                data={[...filteredCountries]}
                keyExtractor={(item) => `${item.iso}-${item.dialCode}`}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={
                  <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                    {t('phoneInput.noMatches')}
                  </Text>
                }
                renderItem={({ item }) => {
                  const isSelected =
                    item.iso === selectedCountry.iso &&
                    item.dialCode === selectedCountry.dialCode;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${item.name} ${item.dialCode}`}
                      onPress={() => handleSelectCountry(item)}
                      style={({ pressed }) => [
                        styles.countryRow,
                        {
                          borderBottomColor: theme.border,
                          backgroundColor: pressed
                            ? theme.surfaceAlt
                            : 'transparent',
                        },
                      ]}
                    >
                      <View style={styles.countryRowLeft}>
                        <Text
                          style={[
                            styles.countryIso,
                            { color: theme.textMuted },
                          ]}
                        >
                          {item.iso}
                        </Text>
                        <Text
                          style={[
                            styles.countryName,
                            { color: theme.textPrimary },
                          ]}
                        >
                          {item.name}
                        </Text>
                      </View>
                      <View style={styles.countryRowRight}>
                        <Text
                          style={[
                            styles.countryDial,
                            { color: theme.textMuted },
                          ]}
                        >
                          {item.dialCode}
                        </Text>
                        {isSelected ? (
                          <Check
                            size={18}
                            strokeWidth={2}
                            color={theme.primary}
                          />
                        ) : null}
                      </View>
                    </Pressable>
                  );
                }}
              />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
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
  fieldRow: {
    minHeight: 50,
    borderRadius: radius.input,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  countryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
    paddingHorizontal: spacing[3],
    height: '100%',
    minHeight: 48,
    borderRightWidth: borderWidth.hairline,
  },
  countryCodeText: {
    ...typography.mono,
    fontWeight: '600',
  },
  numberInput: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: spacing[3],
    ...typography.body,
  },
  helper: {
    ...typography.bodySmall,
  },
  error: {
    ...typography.bodySmall,
    fontWeight: '500',
  },
  modalSafe: {
    flex: 1,
  },
  modalCenter: {
    flex: 1,
    alignItems: 'center',
  },
  modalFrame: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    paddingHorizontal: spacing[5],
    paddingTop: spacing[4],
    gap: spacing[4],
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing[3],
    borderBottomWidth: borderWidth.hairline,
  },
  modalTitle: {
    ...typography.h2,
  },
  closeBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    borderWidth: borderWidth.hairline,
    borderRadius: radius.input,
    paddingHorizontal: spacing[3],
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
  },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[3],
    borderBottomWidth: borderWidth.hairline,
    minHeight: 50,
  },
  countryRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    flex: 1,
  },
  countryIso: {
    ...typography.mono,
    width: 28,
    fontWeight: '600',
  },
  countryName: {
    ...typography.body,
    flex: 1,
  },
  countryRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  countryDial: {
    ...typography.mono,
  },
  emptyText: {
    ...typography.bodySmall,
    textAlign: 'center',
    paddingVertical: spacing[6],
  },
});
