import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { useAppTranslation } from '../../i18n';
import { ApiClientError } from '../../lib/apiClient';
import {
  borderWidth,
  getCardElevation,
  getPalette,
  layout,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';
import { PillButton } from '../ui/PillButton';
import { StatusBanner } from '../ui/StatusBanner';

export interface DeleteAccountModalProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onConfirmDelete: () => Promise<void>;
}

const CONFIRMATION_KEYWORD = 'DELETE';

export function DeleteAccountModal({
  visible,
  onClose,
  onConfirmDelete,
}: DeleteAccountModalProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();

  const [typedConfirmation, setTypedConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTypedConfirmation('');
      setDeleting(false);
      setErrorMessage(null);
    }
  }, [visible]);

  const isConfirmed = typedConfirmation.trim() === CONFIRMATION_KEYWORD;
  const canDelete = isConfirmed && !deleting;

  const handleDelete = async () => {
    if (!canDelete) {
      return;
    }
    setDeleting(true);
    setErrorMessage(null);

    try {
      await onConfirmDelete();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setErrorMessage(t('common.states.errorUnauthorized'));
      } else if (err instanceof ApiClientError && err.status === 403) {
        setErrorMessage(t('common.states.errorForbidden'));
      } else if (err instanceof ApiClientError && err.status === 0) {
        setErrorMessage(t('common.states.errorOffline'));
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : t('common.states.errorGeneric'),
        );
      }
      setDeleting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!deleting) {
          onClose();
        }
      }}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.backdrop}>
          <View
            style={[
              styles.card,
              elevation,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollInner}
            >
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: theme.coralTint },
                ]}
              >
                <AlertTriangle
                  size={22}
                  strokeWidth={1.75}
                  color={theme.coral}
                />
              </View>

              <View style={styles.headerBlock}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  {t('account.deleteTitle')}
                </Text>
                <Text style={[styles.body, { color: theme.textMuted }]}>
                  {t('account.deleteWarning')}
                </Text>
              </View>

              <View
                style={[
                  styles.bulletsBlock,
                  {
                    borderTopColor: theme.border,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.bulletItem, { color: theme.textPrimary }]}>
                  {`· ${t('account.deleteBulletProfile')}`}
                </Text>
                <Text style={[styles.bulletItem, { color: theme.textPrimary }]}>
                  {`· ${t('account.deleteBulletContacts')}`}
                </Text>
                <Text style={[styles.bulletItem, { color: theme.textPrimary }]}>
                  {`· ${t('account.deleteBulletSession')}`}
                </Text>
              </View>

              {errorMessage ? (
                <StatusBanner tone="error" message={errorMessage} />
              ) : null}

              <View style={styles.confirmBlock}>
                <Text
                  style={[styles.confirmLabel, { color: theme.textPrimary }]}
                >
                  {t('account.deleteConfirmPrompt')}
                </Text>
                <TextInput
                  value={typedConfirmation}
                  onChangeText={setTypedConfirmation}
                  placeholder={t('account.deleteConfirmPlaceholder')}
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!deleting}
                  accessibilityLabel={t('account.deleteConfirmPrompt')}
                  testID="delete-account-confirm-input"
                  style={[
                    styles.confirmInput,
                    {
                      backgroundColor: theme.surfaceAlt,
                      borderColor: isConfirmed ? theme.coral : theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                />
              </View>

              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('account.deleteAction')}
                  accessibilityState={{
                    disabled: !canDelete,
                    busy: deleting,
                  }}
                  disabled={!canDelete}
                  onPress={() => void handleDelete()}
                  testID="delete-account-confirm-button"
                  style={({ pressed }) => [
                    styles.destructivePill,
                    {
                      backgroundColor: theme.coral,
                      opacity: !canDelete ? 0.42 : pressed ? 0.88 : 1,
                    },
                  ]}
                >
                  {deleting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : null}
                  <Text style={styles.destructivePillText}>
                    {deleting
                      ? t('account.deletingAction')
                      : t('account.deleteAction')}
                  </Text>
                </Pressable>

                <PillButton
                  label={t('common.actions.cancel')}
                  variant="secondary"
                  disabled={deleting}
                  onPress={onClose}
                  testID="delete-account-cancel-button"
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 17, 26, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing[5],
  },
  card: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    maxHeight: '90%',
    borderWidth: borderWidth.hairline,
    borderRadius: radius.card,
    padding: spacing[6],
  },
  scrollInner: {
    gap: spacing[4],
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBlock: {
    gap: spacing[1],
  },
  title: {
    ...typography.h2,
  },
  body: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  bulletsBlock: {
    borderTopWidth: borderWidth.hairline,
    borderBottomWidth: borderWidth.hairline,
    paddingVertical: spacing[3],
    gap: spacing[2],
  },
  bulletItem: {
    ...typography.bodySmall,
    lineHeight: 20,
  },
  confirmBlock: {
    gap: spacing[2],
  },
  confirmLabel: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  confirmInput: {
    minHeight: 48,
    borderWidth: borderWidth.hairline,
    borderRadius: radius.input,
    paddingHorizontal: spacing[4],
    ...typography.mono,
    fontSize: 15,
    fontWeight: '600',
  },
  actions: {
    gap: spacing[2],
    paddingTop: spacing[1],
  },
  destructivePill: {
    minHeight: 52,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    width: '100%',
  },
  destructivePillText: {
    ...typography.bodyMedium,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
