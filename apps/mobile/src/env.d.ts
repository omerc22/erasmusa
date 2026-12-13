/**
 * Restricts client-side `process.env` access strictly to public Expo variables.
 * Secret keys MUST NEVER be exposed to the mobile bundle.
 */
declare const process: {
  readonly env: {
    readonly EXPO_PUBLIC_APP_ENV?: string;
    readonly EXPO_PUBLIC_API_URL?: string;
    readonly EXPO_PUBLIC_API_BASE_URL?: string;
  };
};
