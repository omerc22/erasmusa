import { CURRENT_POLICY_VERSION } from '@erasmus/shared';

export type LegalDocumentType = 'privacy' | 'terms';

export interface LegalSection {
  readonly heading: string;
  readonly body: string;
}

export interface LegalDocument {
  readonly type: LegalDocumentType;
  readonly title: string;
  readonly lastUpdated: string;
  readonly policyVersion: string;
  readonly intro: string;
  readonly sections: readonly LegalSection[];
}

export const LEGAL_DOCUMENTS: Record<LegalDocumentType, LegalDocument> = {
  privacy: {
    type: 'privacy',
    title: 'Privacy Policy and Information Notice',
    lastUpdated: 'December 2026',
    policyVersion: CURRENT_POLICY_VERSION,
    intro:
      'erasmusa connects incoming exchange students with verified local student buddies. This notice explains what personal information we collect, why we use it, and how you stay in control.',
    sections: [
      {
        heading: '1. Account and Student Verification',
        body: 'We collect your university email address, chosen role (incoming student or local buddy), and university affiliation. Active student status is verified through Studid via your official university sign-in. erasmusa never sees or stores your university password.',
      },
      {
        heading: '2. Learning Agreement PDF',
        body: 'Incoming students upload their Learning Agreement PDF to confirm their host university and city. Your PDF is read in temporary memory only and is permanently destroyed immediately after your host university is confirmed. We never save the file to storage.',
      },
      {
        heading: '3. Profile Information and Photos',
        body: 'You provide your name (shown to matches as your full name, first name only, or initials based on your privacy setting), age, degree level, home and host cities, interests, and an optional profile photo. Hidden camera and location details are automatically stripped from uploaded photos.',
      },
      {
        heading: '4. Emergency Contacts and SOS Alerts',
        body: 'Your primary phone number and optional backup contact are kept strictly private and are never shown to other students. They are accessed only if you trigger an SOS alert or in an urgent situation requiring safety team or authority escalation.',
      },
      {
        heading: '5. Location Privacy',
        body: 'Buddy matching uses your approximate campus area or rounded distance only. Your exact location is never shared with other students unless you explicitly choose to send a location pin inside a chat or share it during an SOS alert.',
      },
      {
        heading: '6. Safety, Moderation, and Blocking',
        body: 'When you report a user, unmatch and block someone, or trigger an SOS alert, our safety team reviews the relevant details to protect students and prevent blocked or banned accounts from matching with you again.',
      },
      {
        heading: '7. Data Hosting and International Transfers',
        body: 'Your account data is hosted securely on AWS cloud infrastructure (EU and international regions depending on service availability). Explicit cross-border transfer consent is requested separately during signup.',
      },
      {
        heading: '8. Your Rights and Account Deletion',
        body: 'You can update your optional consents (including location matching, cross-border transfer, and product updates) at any time in Privacy and permissions. You can also permanently delete your account from Settings, which erases your profile data, uploaded photo, notification tokens, and active sessions.',
      },
    ],
  },
  terms: {
    type: 'terms',
    title: 'Terms of Service',
    lastUpdated: 'December 2026',
    policyVersion: CURRENT_POLICY_VERSION,
    intro:
      'By creating an erasmusa account, you agree to use the platform respectfully and in accordance with these Terms of Service.',
    sections: [
      {
        heading: '1. Eligibility and Student Status',
        body: 'erasmusa is exclusively for university students participating in or supporting exchange semesters. You must verify active student status through Studid and provide accurate university and arrival details.',
      },
      {
        heading: '2. Community Conduct',
        body: 'erasmusa is a trusted peer hospitality and city-arrival community. Harassment, impersonation, spam, commercial solicitation, or unsafe behavior is strictly prohibited and may result in immediate account suspension or permanent ban.',
      },
      {
        heading: '3. Safety and Emergency Features',
        body: 'SOS and reporting tools are provided to support student safety. In an immediate physical emergency, always contact local emergency services (such as 112) first. Misuse or false emergency reports may lead to account restrictions.',
      },
      {
        heading: '4. Content and Privacy',
        body: 'You are responsible for the messages and photos you share. Do not share another student\'s personal information, photos, or private conversations outside the app without their permission.',
      },
      {
        heading: '5. Account Termination',
        body: 'You may delete your account at any time in Settings. erasmusa reserves the right to suspend or ban accounts that violate these terms or pose a safety risk to the student community.',
      },
    ],
  },
};
