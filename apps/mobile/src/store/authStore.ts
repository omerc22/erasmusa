import { create } from 'zustand';
import type {
  AuthState as ApiAuthState,
  LoginRequest,
  PartialUser,
  RegisterRequest,
  VerifiedUser,
} from '@erasmus/shared';
import { apiClient, type ApiClient } from '../lib/api';
import {
  expoSecureTokenStorage,
  type PersistedSessionSnapshot,
  type SecureTokenStorage,
} from '../lib/secureStorage';
import { useChatCacheStore } from './chatCacheStore';

/**
 * Strict Mobile Auth State Machine Discriminated Union.
 */
export type MobileAuthState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'pending_edu_verification'; email: string }
  | { status: 'onboarding'; user: PartialUser }
  | { status: 'authenticated'; user: VerifiedUser };

export interface AuthStore {
  readonly authState: MobileAuthState;
  readonly preGuideSkipped: boolean;
  bootstrap(): Promise<void>;
  skipPreGuide(): void;
  resetPreGuide(): void;
  login(input: LoginRequest): Promise<void>;
  register(input: RegisterRequest): Promise<void>;
  syncAuthState(apiState: ApiAuthState, fallbackEmail?: string): Promise<void>;
  logout(): Promise<void>;
  deleteAccount(): Promise<void>;
  forceUnauthenticated(): void;
}

export function mapApiAuthStateToMobile(
  apiState: ApiAuthState,
  fallbackEmail: string,
): MobileAuthState {
  switch (apiState.status) {
    case 'unauthenticated':
      return { status: 'unauthenticated' };
    case 'pending_edu_verification':
      return { status: 'pending_edu_verification', email: fallbackEmail };
    case 'onboarding':
      return { status: 'onboarding', user: apiState.user };
    case 'authenticated':
      return { status: 'authenticated', user: apiState.user };
  }
}

function toPersistedSnapshot(
  state: MobileAuthState,
): PersistedSessionSnapshot | null {
  switch (state.status) {
    case 'pending_edu_verification':
      return { status: 'pending_edu_verification', email: state.email };
    case 'onboarding':
      return { status: 'onboarding', user: state.user };
    case 'authenticated':
      return { status: 'authenticated', user: state.user };
    case 'loading':
    case 'unauthenticated':
      return null;
  }
}

export function createAuthStore(
  client: ApiClient,
  storage: SecureTokenStorage,
) {
  const store = create<AuthStore>((set) => ({
    authState: { status: 'loading' },
    preGuideSkipped: false,

    async bootstrap(): Promise<void> {
      set({ authState: { status: 'loading' } });
      try {
        const [accessToken, refreshToken, snapshot] = await Promise.all([
          storage.getAccessToken(),
          storage.getRefreshToken(),
          storage.getSessionSnapshot(),
        ]);

        if (accessToken === null || refreshToken === null || snapshot === null) {
          await storage.clearAll();
          set({ authState: { status: 'unauthenticated' } });
          return;
        }

        set({ authState: snapshot });
      } catch {
        await storage.clearAll();
        set({ authState: { status: 'unauthenticated' } });
      }
    },

    skipPreGuide(): void {
      set({ preGuideSkipped: true });
    },

    resetPreGuide(): void {
      set({ preGuideSkipped: false });
    },

    async login(input: LoginRequest): Promise<void> {
      const response = await client.login(input);
      const nextState = mapApiAuthStateToMobile(response.authState, input.email);
      const snapshot = toPersistedSnapshot(nextState);
      if (snapshot !== null) {
        await storage.setSessionSnapshot(snapshot);
      } else {
        await storage.clearAll();
      }
      set({ authState: nextState });
    },

    async register(input: RegisterRequest): Promise<void> {
      const response = await client.register(input);
      const nextState = mapApiAuthStateToMobile(response.authState, input.email);
      const snapshot = toPersistedSnapshot(nextState);
      if (snapshot !== null) {
        await storage.setSessionSnapshot(snapshot);
      } else {
        await storage.clearAll();
      }
      set({ authState: nextState });
    },

    async syncAuthState(
      apiState: ApiAuthState,
      fallbackEmail = '',
    ): Promise<void> {
      const nextState = mapApiAuthStateToMobile(apiState, fallbackEmail);
      const snapshot = toPersistedSnapshot(nextState);
      if (snapshot !== null) {
        await storage.setSessionSnapshot(snapshot);
      } else {
        await storage.clearAll();
      }
      set({ authState: nextState });
    },

    async logout(): Promise<void> {
      try {
        await client.logout();
      } finally {
        useChatCacheStore.getState().clearAllCache();
        set({ authState: { status: 'unauthenticated' } });
      }
    },

    async deleteAccount(): Promise<void> {
      await client.deleteAccount();
      await storage.clearAll();
      useChatCacheStore.getState().clearAllCache();
      set({
        authState: { status: 'unauthenticated' },
        preGuideSkipped: false,
      });
    },

    forceUnauthenticated(): void {
      useChatCacheStore.getState().clearAllCache();
      set({ authState: { status: 'unauthenticated' } });
    },
  }));

  client.setOnSessionExpired(() => {
    store.getState().forceUnauthenticated();
  });

  return store;
}

export const useAuthStore = createAuthStore(apiClient, expoSecureTokenStorage);
