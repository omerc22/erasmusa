import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import {
  EmailSchema,
  PartialUserSchema,
  VerifiedUserSchema,
  type PartialUser,
  type VerifiedUser,
} from '@erasmus/shared';

const ACCESS_TOKEN_KEY = 'erasmus.auth.access_token';
const REFRESH_TOKEN_KEY = 'erasmus.auth.refresh_token';
const SESSION_SNAPSHOT_KEY = 'erasmus.auth.session_snapshot';

export const PersistedSessionSnapshotSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('pending_edu_verification'),
    email: EmailSchema,
  }),
  z.strictObject({
    status: z.literal('onboarding'),
    user: PartialUserSchema,
  }),
  z.strictObject({
    status: z.literal('authenticated'),
    user: VerifiedUserSchema,
  }),
]);

export type PersistedSessionSnapshot =
  | { status: 'pending_edu_verification'; email: string }
  | { status: 'onboarding'; user: PartialUser }
  | { status: 'authenticated'; user: VerifiedUser };

export interface StoredTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
}

/**
 * Abstract secure storage contract backed EXCLUSIVELY by `expo-secure-store` on devices.
 * Never backed by AsyncStorage.
 */
export interface SecureTokenStorage {
  getAccessToken(): Promise<string | null>;
  getRefreshToken(): Promise<string | null>;
  setTokens(tokens: StoredTokens): Promise<void>;
  getSessionSnapshot(): Promise<PersistedSessionSnapshot | null>;
  setSessionSnapshot(snapshot: PersistedSessionSnapshot): Promise<void>;
  clearAll(): Promise<void>;
}

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/**
 * Volatile in-memory fallback used ONLY on Expo Web where native iOS Keychain /
 * Android Keystore does not exist. Never touches localStorage or AsyncStorage.
 */
const webVolatileMemoryStore = new Map<string, string>();

async function readSecureKey(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return webVolatileMemoryStore.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key, SECURE_STORE_OPTIONS);
}

async function writeSecureKey(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    webVolatileMemoryStore.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, SECURE_STORE_OPTIONS);
}

async function deleteSecureKey(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    webVolatileMemoryStore.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key, SECURE_STORE_OPTIONS);
}

export const expoSecureTokenStorage: SecureTokenStorage = {
  async getAccessToken(): Promise<string | null> {
    return readSecureKey(ACCESS_TOKEN_KEY);
  },

  async getRefreshToken(): Promise<string | null> {
    return readSecureKey(REFRESH_TOKEN_KEY);
  },

  async setTokens(tokens: StoredTokens): Promise<void> {
    await Promise.all([
      writeSecureKey(ACCESS_TOKEN_KEY, tokens.accessToken),
      writeSecureKey(REFRESH_TOKEN_KEY, tokens.refreshToken),
    ]);
  },

  async getSessionSnapshot(): Promise<PersistedSessionSnapshot | null> {
    const raw = await readSecureKey(SESSION_SNAPSHOT_KEY);
    if (raw === null) {
      return null;
    }

    try {
      const decoded: unknown = JSON.parse(raw);
      const parsed = PersistedSessionSnapshotSchema.safeParse(decoded);
      if (!parsed.success) {
        await deleteSecureKey(SESSION_SNAPSHOT_KEY);
        return null;
      }
      return parsed.data;
    } catch {
      await deleteSecureKey(SESSION_SNAPSHOT_KEY);
      return null;
    }
  },

  async setSessionSnapshot(snapshot: PersistedSessionSnapshot): Promise<void> {
    const validated = PersistedSessionSnapshotSchema.parse(snapshot);
    await writeSecureKey(SESSION_SNAPSHOT_KEY, JSON.stringify(validated));
  },

  async clearAll(): Promise<void> {
    await Promise.all([
      deleteSecureKey(ACCESS_TOKEN_KEY),
      deleteSecureKey(REFRESH_TOKEN_KEY),
      deleteSecureKey(SESSION_SNAPSHOT_KEY),
    ]);
  },
};
