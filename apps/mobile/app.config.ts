import type { ConfigContext, ExpoConfig } from 'expo/config';

type AppEnvironmentName = 'dev' | 'staging' | 'prod';

const DEFAULT_API_URLS: Record<AppEnvironmentName, string> = {
  dev: 'http://localhost:3000',
  staging: 'https://staging-api.erasmusa.app',
  prod: 'https://api.erasmusa.app',
};

function resolveAppEnv(): AppEnvironmentName {
  const raw = (process.env.EXPO_PUBLIC_APP_ENV ?? 'dev').trim().toLowerCase();
  if (raw === 'prod' || raw === 'production') {
    return 'prod';
  }
  if (raw === 'staging') {
    return 'staging';
  }
  return 'dev';
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const appEnv = resolveAppEnv();
  const explicitApiUrl =
    process.env.EXPO_PUBLIC_API_URL?.trim() ||
    process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ||
    '';
  const apiUrl =
    explicitApiUrl.length > 0 ? explicitApiUrl : DEFAULT_API_URLS[appEnv];

  return {
    ...config,
    name: appEnv === 'prod' ? 'erasmusa' : `erasmusa (${appEnv})`,
    slug: 'erasmusa',
    scheme: 'erasmusa',
    version: '1.0.0',
    userInterfaceStyle: 'automatic',
    android: {
      package: 'com.erasmusa.app',
    },
    ios: {
      bundleIdentifier: 'com.erasmusa.app',
    },
    plugins: ['expo-router', 'expo-secure-store'],
    web: {
      bundler: 'metro',
    },
    extra: {
      appEnv,
      apiUrl,
    },
  };
};
