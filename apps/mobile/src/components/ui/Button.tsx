import {
  PillButton,
  type PillButtonProps,
  type PillButtonVariant,
} from './PillButton';

export type ButtonVariant = PillButtonVariant;
export type ButtonProps = PillButtonProps;

export function Button(props: ButtonProps) {
  return <PillButton {...props} />;
}
