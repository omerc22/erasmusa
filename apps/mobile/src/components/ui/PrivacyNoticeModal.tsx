import { LegalDocumentModal } from './LegalDocumentModal';

export interface PrivacyNoticeModalProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onAcknowledge: () => void;
}

export function PrivacyNoticeModal({
  visible,
  onClose,
  onAcknowledge,
}: PrivacyNoticeModalProps) {
  return (
    <LegalDocumentModal
      visible={visible}
      documentType="privacy"
      onClose={onClose}
      onAcknowledge={onAcknowledge}
    />
  );
}
