import { create } from 'zustand';
import type {
  ChatMessage,
  MatchCard,
  MatchListItem,
  MatchOverviewResponse,
} from '@erasmus/shared';

export interface ChatCacheThread {
  readonly messages: readonly ChatMessage[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface ChatCacheStore {
  readonly matchesList: readonly MatchListItem[];
  readonly peerProfilesByUserId: Readonly<Record<string, MatchCard>>;
  readonly threadsByMatchId: Readonly<Record<string, ChatCacheThread>>;
  readonly blockedUserIds: Readonly<Record<string, true>>;
  readonly blockedMatchIds: Readonly<Record<string, true>>;
  readonly overview: MatchOverviewResponse | null;
  setMatchesList(items: readonly MatchListItem[]): void;
  setOverview(overview: MatchOverviewResponse | null): void;
  setThreadPage(
    matchId: string,
    page: {
      readonly messages: readonly ChatMessage[];
      readonly nextCursor: string | null;
      readonly hasMore: boolean;
    },
  ): void;
  prependOlderMessages(
    matchId: string,
    page: {
      readonly messages: readonly ChatMessage[];
      readonly nextCursor: string | null;
      readonly hasMore: boolean;
    },
  ): void;
  appendMessage(matchId: string, message: ChatMessage): void;
  purgeBlockedUserAndMatch(input: {
    readonly matchId: string;
    readonly blockedUserId: string;
  }): void;
  clearAllCache(): void;
}

export function createChatCacheStore() {
  return create<ChatCacheStore>((set) => ({
    matchesList: [],
    peerProfilesByUserId: {},
    threadsByMatchId: {},
    blockedUserIds: {},
    blockedMatchIds: {},
    overview: null,

    setMatchesList(items): void {
      set((state) => {
        const filtered = items.filter(
          (item) =>
            !state.blockedMatchIds[item.match.matchId] &&
            !state.blockedUserIds[item.match.peerUserId],
        );
        const nextProfiles: Record<string, MatchCard> = {
          ...state.peerProfilesByUserId,
        };
        for (const item of filtered) {
          nextProfiles[item.match.peerUserId] = item.match;
        }
        return {
          matchesList: filtered,
          peerProfilesByUserId: nextProfiles,
        };
      });
    },

    setOverview(overview): void {
      set((state) => {
        if (
          overview?.activeMatch &&
          (state.blockedMatchIds[overview.activeMatch.matchId] ||
            state.blockedUserIds[overview.activeMatch.peerUserId])
        ) {
          return {
            overview: {
              ...overview,
              state: 'idle',
              activeMatch: null,
            },
          };
        }

        if (overview?.activeMatch) {
          return {
            overview,
            peerProfilesByUserId: {
              ...state.peerProfilesByUserId,
              [overview.activeMatch.peerUserId]: overview.activeMatch,
            },
          };
        }

        return { overview };
      });
    },

    setThreadPage(matchId, page): void {
      set((state) => {
        if (state.blockedMatchIds[matchId]) {
          return state;
        }
        return {
          threadsByMatchId: {
            ...state.threadsByMatchId,
            [matchId]: {
              messages: [...page.messages],
              nextCursor: page.nextCursor,
              hasMore: page.hasMore,
            },
          },
        };
      });
    },

    prependOlderMessages(matchId, page): void {
      set((state) => {
        if (state.blockedMatchIds[matchId]) {
          return state;
        }
        const current = state.threadsByMatchId[matchId];
        const existing = current?.messages ?? [];
        const seen = new Set(existing.map((m) => m.id));
        const older = page.messages.filter((m) => !seen.has(m.id));
        return {
          threadsByMatchId: {
            ...state.threadsByMatchId,
            [matchId]: {
              messages: [...older, ...existing],
              nextCursor: page.nextCursor,
              hasMore: page.hasMore,
            },
          },
        };
      });
    },

    appendMessage(matchId, message): void {
      set((state) => {
        if (
          state.blockedMatchIds[matchId] ||
          state.blockedUserIds[message.senderUserId]
        ) {
          return state;
        }
        const current = state.threadsByMatchId[matchId];
        const existing = current?.messages ?? [];
        if (existing.some((m) => m.id === message.id)) {
          return state;
        }

        const preview =
          message.messageType === 'location_share'
            ? (message.sharedLocation?.label ?? null)
            : (message.body?.slice(0, 160) ?? null);

        const nextMatches = state.matchesList.map((item) =>
          item.match.matchId === matchId
            ? {
                ...item,
                lastMessagePreview: preview,
                lastMessageAt: message.createdAt,
              }
            : item,
        );

        return {
          matchesList: nextMatches,
          threadsByMatchId: {
            ...state.threadsByMatchId,
            [matchId]: {
              messages: [...existing, message],
              nextCursor: current?.nextCursor ?? null,
              hasMore: current?.hasMore ?? false,
            },
          },
        };
      });
    },

    purgeBlockedUserAndMatch({ matchId, blockedUserId }): void {
      set((state) => {
        const nextProfiles: Record<string, MatchCard> = {};
        for (const [userId, card] of Object.entries(
          state.peerProfilesByUserId,
        )) {
          if (userId !== blockedUserId && card.matchId !== matchId) {
            nextProfiles[userId] = card;
          }
        }

        const purgedMatchIds = new Set<string>([matchId]);
        for (const item of state.matchesList) {
          if (item.match.peerUserId === blockedUserId) {
            purgedMatchIds.add(item.match.matchId);
          }
        }

        const nextThreads: Record<string, ChatCacheThread> = {};
        for (const [threadMatchId, thread] of Object.entries(
          state.threadsByMatchId,
        )) {
          if (!purgedMatchIds.has(threadMatchId)) {
            nextThreads[threadMatchId] = {
              ...thread,
              messages: thread.messages.filter(
                (msg) => msg.senderUserId !== blockedUserId,
              ),
            };
          }
        }

        const nextBlockedMatches: Record<string, true> = {
          ...state.blockedMatchIds,
        };
        for (const id of purgedMatchIds) {
          nextBlockedMatches[id] = true;
        }

        const nextOverview =
          state.overview?.activeMatch &&
          (state.overview.activeMatch.matchId === matchId ||
            state.overview.activeMatch.peerUserId === blockedUserId)
            ? {
                ...state.overview,
                state: 'idle' as const,
                activeMatch: null,
              }
            : state.overview;

        return {
          matchesList: state.matchesList.filter(
            (item) =>
              item.match.matchId !== matchId &&
              item.match.peerUserId !== blockedUserId,
          ),
          peerProfilesByUserId: nextProfiles,
          threadsByMatchId: nextThreads,
          blockedUserIds: {
            ...state.blockedUserIds,
            [blockedUserId]: true,
          },
          blockedMatchIds: nextBlockedMatches,
          overview: nextOverview,
        };
      });
    },

    clearAllCache(): void {
      set({
        matchesList: [],
        peerProfilesByUserId: {},
        threadsByMatchId: {},
        blockedUserIds: {},
        blockedMatchIds: {},
        overview: null,
      });
    },
  }));
}

export const useChatCacheStore = createChatCacheStore();
