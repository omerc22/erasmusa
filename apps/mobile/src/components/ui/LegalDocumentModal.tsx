import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import {
  LEGAL_DOCUMENTS,
  type LegalDocumentType,
} from '../../content/legal/legalDocuments';
import { useAppTranslation } from '../../i18n';
import {
  borderWidth,
  getPalette,
  layout,
  spacing,
  typography,
} from '../../theme/tokens';
import { PillButton } from './PillButton';

export interface LegalDocumentModalProps {
  readonly visible: boolean;
  readonly documentType: LegalDocumentType;
  readonly onClose: () => void;
  readonly onAcknowledge?: () => void;
  readonly acknowledgeLabel?: string;
}

export function LegalDocumentModal({
  visible,
  documentType,
  onClose,
  onAcknowledge,
  acknowledgeLabel,
}: LegalDocumentModalProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const { t } = useAppTranslation();
  const doc = LEGAL_DOCUMENTS[documentType];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.surface }]}>
        <View style={styles.center}>
          <View style={styles.frame}>
            <View
              style={[
                styles.header,
                { borderBottomColor: theme.border },
              ]}
            >
              <View style={styles.headerText}>
                <Text
                  accessibilityRole="header"
                  style={[styles.title, { color: theme.textPrimary }]}
                >
                  {doc.title}
                </Text>
                <Text style={[styles.version, { color: theme.textMuted }]}>
                  {`${t('legal.lastUpdatedLabel')}: ${doc.lastUpdated} · ${t('legal.versionLabel')} ${doc.policyVersion}`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.actions.close')}
                onPress={onClose}
                testID="legal-modal-close-button"
                style={styles.closeBtn}
              >
                <X size={20} strokeWidth={1.75} color={theme.textPrimary} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.bodyScroll}
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.intro, { color: theme.textPrimary }]}>
                {doc.intro}
              </Text>

              {doc.sections.map((section) => (
                <View key={section.heading} style={styles.section}>
                  <Text
                    style={[styles.sectionHeading, { color: theme.textPrimary }]}
                  >
                    {section.heading}
                  </Text>
                  <Text
                    style={[styles.sectionBody, { color: theme.textMuted }]}
                  >
                    {section.body}
                  </Text>
                </View>
              ))}
            </ScrollView>

            <View style={[styles.footer, { borderTopColor: theme.border }]}>
              {onAcknowledge ? (
                <PillButton
                  label={acknowledgeLabel ?? t('consents.modalAcknowledge')}
                  onPress={onAcknowledge}
                  testID="legal-modal-acknowledge-button"
                />
              ) : (
                <PillButton
                  label={t('common.actions.close')}
                  variant="secondary"
                  onPress={onClose}
                  testID="legal-modal-done-button"
                />
              )}
            </View>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    paddingHorizontal: spacing[6],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[4],
    borderBottomWidth: borderWidth.hairline,
    gap: spacing[3],
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...typography.h2,
  },
  version: {
    ...typography.caption,
  },
  closeBtn: {
    padding: spacing[2],
  },
  bodyScroll: {
    paddingVertical: spacing[5],
    gap: spacing[5],
  },
  intro: {
    ...typography.body,
    lineHeight: 23,
  },
  section: {
    gap: spacing[2],
  },
  sectionHeading: {
    ...typography.h3,
    fontSize: 16,
  },
  sectionBody: {
    ...typography.bodySmall,
    lineHeight: 22,
  },
  footer: {
    paddingVertical: spacing[4],
    borderTopWidth: borderWidth.hairline,
  },
});
