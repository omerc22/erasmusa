import { NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import { ApiClient } from './apiClient';
import { expoSecureTokenStorage } from './secureStorage';

export {
  ApiClient,
  ApiClientError,
  type ApiClientConfig,
  type ApiRequestOptions,
  type FetchLike,
} from './apiClient';

const PRIVATE_LAN_HOST_RE =
  /^(localhost|127\.0\.0\.1|::1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|\[?(?:fe80|fc[0-9a-f]{2}|fd[0-9a-f]{2}):[0-9a-f:]+\]?)$/i;

function formatHostForUrl(host: string): string {
  const trimmed = host.trim();
  if (trimmed.includes(':') && !trimmed.startsWith('[')) {
    return `[${trimmed}]`;
  }
  return trimmed;
}

function extractHostFromUri(rawUri: string | undefined | null): string | null {
  if (typeof rawUri !== 'string' || rawUri.trim().length === 0) {
    return null;
  }
  const trimmed = rawUri.trim();
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `http://${trimmed}`;
    const parsed = new URL(withScheme);
    return parsed.hostname.length > 0 ? parsed.hostname : null;
  } catch {
    const withoutScheme = trimmed.replace(/^[a-zA-Z]+:\/\//, '');
    const hostPort = withoutScheme.split('/')[0] ?? '';
    if (hostPort.startsWith('[')) {
      const endBracket = hostPort.indexOf(']');
      if (endBracket > 1) {
        return hostPort.slice(0, endBracket + 1);
      }
    }
    const host = hostPort.split(':')[0]?.trim();
    return host && host.length > 0 ? host : null;
  }
}

function resolveExpoDevHost(): string | null {
  // 1. Expo SDK 58+ expoConfig.hostUri (e.g. "172.20.10.2:8081" or "192.168.1.45:8081")
  const fromExpoConfig = extractHostFromUri(Constants.expoConfig?.hostUri);
  if (fromExpoConfig !== null) {
    return fromExpoConfig;
  }

  // 2. Expo Go manifest2 debuggerHost fallback
  const manifestExtra = (
    Constants as unknown as {
      manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } };
    }
  ).manifest2?.extra?.expoGo?.debuggerHost;
  const fromManifest2 = extractHostFromUri(manifestExtra);
  if (fromManifest2 !== null) {
    return fromManifest2;
  }

  // 3. React Native Metro bundle scriptURL fallback (works on iOS/Android hotspot & Wi-Fi)
  const scriptUrl = (
    NativeModules as { SourceCode?: { scriptURL?: string } }
  ).SourceCode?.scriptURL;
  const fromScriptUrl = extractHostFromUri(scriptUrl);
  if (fromScriptUrl !== null) {
    return fromScriptUrl;
  }

  return null;
}

function resolveConfiguredApiUrl(): string | null {
  const envUrl =
    process.env.EXPO_PUBLIC_API_URL?.trim() ||
    process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (envUrl && envUrl.length > 0) {
    return envUrl;
  }

  const extra = Constants.expoConfig?.extra as
    | { readonly apiUrl?: unknown }
    | undefined;
  if (typeof extra?.apiUrl === 'string' && extra.apiUrl.trim().length > 0) {
    return extra.apiUrl.trim();
  }

  return null;
}

function resolveApiBaseUrl(): string {
  const configured = resolveConfiguredApiUrl();
  const metroHost = Platform.OS !== 'web' ? resolveExpoDevHost() : null;

  if (configured && configured.length > 0) {
    try {
      const parsed = new URL(configured);
      // If .env has localhost or a stale private LAN IP (like an old 192.168.1.28)
      // while Expo is running on a new Wi-Fi / Hotspot LAN IP, auto-swap to the live host!
      if (
        metroHost !== null &&
        PRIVATE_LAN_HOST_RE.test(parsed.hostname) &&
        PRIVATE_LAN_HOST_RE.test(metroHost) &&
        parsed.hostname !== metroHost
      ) {
        parsed.hostname = formatHostForUrl(metroHost);
        return parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      // Fall through if configured URL is malformed
    }
    return configured;
  }

  if (metroHost !== null) {
    return `http://${formatHostForUrl(metroHost)}:3000`;
  }

  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.location?.hostname
  ) {
    return `${window.location.protocol}//${formatHostForUrl(window.location.hostname)}:3000`;
  }

  return 'http://localhost:3000';
}

export const apiClient = new ApiClient({
  baseUrl: resolveApiBaseUrl(),
  storage: expoSecureTokenStorage,
  fetchFn: (input, init) => fetch(input, init),
});
