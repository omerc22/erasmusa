import { StatusBanner, type StatusBannerTone } from './StatusBanner';

export type BannerTone = 'error' | 'info' | 'verified' | 'success' | 'warning';

export interface BannerProps {
  readonly message: string;
  readonly tone: BannerTone;
  readonly testID?: string;
}

export function Banner({ message, tone, testID }: BannerProps) {
  const mapped: StatusBannerTone =
    tone === 'verified' ? 'success' : tone;
  return <StatusBanner message={message} tone={mapped} testID={testID} />;
}
