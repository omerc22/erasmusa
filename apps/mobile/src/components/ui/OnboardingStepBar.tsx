import { OnboardingProgress } from './OnboardingProgress';

export interface OnboardingStepBarProps {
  readonly currentStep: 1 | 2 | 3 | 4;
}

export function OnboardingStepBar({ currentStep }: OnboardingStepBarProps) {
  return <OnboardingProgress currentStep={currentStep} totalSteps={4} />;
}
