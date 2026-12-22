import { create } from 'zustand';
import {
  AppPreferences,
  FeedMode,
  PlexLibrary,
  PlexServerProfile,
  PlexVideoItem,
  WatchHistoryEntry,
} from '../types/plex';
import { createPlexClient } from '../services/demoClient';
import { PlexClient } from '../services/plexClient';
import { persistentStorage } from '../services/storage';
import { parseEpisodeInfo } from '../utils/episodeParser';
import { normalizeServerUrl } from '../utils/format';

export type MainTab = 'discover' | 'folders' | 'history' | 'search' | 'settings';

export interface ActivePlaylistSession {
  title: string;
  subtitle?: string;
  items: PlexVideoItem[];
  startIndex: number;
  /** Optional initial seek target (in seconds) for the starting item */
  initialSeekSec?: number;
}

const DEFAULT_PREFERENCES: AppPreferences = {
  muted: false,
  volume: 1.0,
  autoPlayNext: true,
  playbackSpeed: 1.0,
  playbackMode: 'auto',
  fitMode: 'smart',
  autoHideControls: true,
  groupSeriesInFolders: true,
  resumeFromPlexOffset: false,
  syncTimelineToPlex: true,
  orientationFilter: 'all',
  durationFilter: 'all',
  selectedLibraryIds: [],
  hiddenLibraryKeys: [],
  folderSort: 'name_asc',
  folderViewLayout: 'grid',
};

export function makeLibraryKey(profile: PlexServerProfile | null, libId: string): string {
  return `${profile?.machineIdentifier || profile?.id || 'default'}:${libId}`;
}

interface AppState {
  hydrated: boolean;
  profiles: PlexServerProfile[];
  activeProfileId: string | null;
  activeProfile: PlexServerProfile | null;
  client: PlexClient | null;

  libraries: PlexLibrary[];
  librariesLoading: boolean;
  favoriteIds: Set<string>;
  watchHistory: WatchHistoryEntry[];
  preferences: AppPreferences;

  activeTab: MainTab;
  feedMode: FeedMode;

  /** Full-screen player overlay launched from Folders, History, or Search */
  playlistSession: ActivePlaylistSession | null;
  /** Immersive fullscreen mode (browser fullscreen + hide nav chrome) */
  isFullscreen: boolean;
  /** Pure screen mode (100% hides all titles/buttons on video so subtitles are never blocked) */
  isPureMode: boolean;
  toastMessage: string | null;

  hydrate: () => Promise<void>;
  loginWithProfile: (profile: PlexServerProfile, rememberCredentials: boolean) => Promise<void>;
  saveAndActivateProfile: (profile: PlexServerProfile) => Promise<void>;
  switchProfile: (profileId: string) => Promise<void>;
  deleteProfile: (profileId: string) => Promise<void>;
  disconnectCurrent: () => Promise<void>;

  loadServerData: () => Promise<void>;
  updatePreferences: (patch: Partial<AppPreferences>) => Promise<void>;
  toggleLibraryVisibility: (libId: string) => Promise<void>;
  setAllLibrariesVisibility: (visible: boolean) => Promise<void>;
  setActiveTab: (tab: MainTab) => void;
  setFeedMode: (mode: FeedMode) => void;

  toggleFavorite: (itemId: string) => Promise<void>;
  recordWatchProgress: (item: PlexVideoItem, positionSec: number, durationSec: number) => void;
  removeHistoryEntry: (entryKey: string) => Promise<void>;
  clearWatchHistory: () => Promise<void>;

  openPlaylist: (session: ActivePlaylistSession) => void;
  closePlaylist: () => void;
  setFullscreen: (value: boolean) => void;
  toggleFullscreen: () => Promise<void>;
  setPureMode: (value: boolean) => void;
  togglePureMode: () => void;
  showToast: (msg: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  hydrated: false,
  profiles: [],
  activeProfileId: null,
  activeProfile: null,
  client: null,

  libraries: [],
  librariesLoading: false,
  favoriteIds: new Set<string>(),
  watchHistory: [],
  preferences: DEFAULT_PREFERENCES,

  activeTab: 'discover',
  feedMode: 'smart',
  playlistSession: null,
  isFullscreen: false,
  isPureMode: false,
  toastMessage: null,

  hydrate: async () => {
    const [savedProfiles, savedActiveId, savedPrefs, savedHistory] = await Promise.all([
      persistentStorage.getItem<PlexServerProfile[]>('profiles'),
      persistentStorage.getItem<string>('active_profile_id'),
      persistentStorage.getItem<Partial<AppPreferences>>('preferences'),
      persistentStorage.getItem<WatchHistoryEntry[]>('watch_history'),
    ]);

    let profiles: PlexServerProfile[] = Array.isArray(savedProfiles) ? savedProfiles : [];
    let activeId: string | null = savedActiveId;

    // Auto-inject Docker runtime-config.js default server if configured and no profiles exist yet
    const runtimeCfg = window.__PLEXTOK_CONFIG__;
    if (
      runtimeCfg &&
      runtimeCfg.defaultToken &&
      (runtimeCfg.defaultServerUrl || runtimeCfg.proxyEnabled)
    ) {
      const envProfileId = 'docker-env-default';
      const hasEnvProfile = profiles.some((p) => p.id === envProfileId);
      if (!hasEnvProfile) {
        const envProfile: PlexServerProfile = {
          id: envProfileId,
          name: runtimeCfg.defaultServerName || 'Docker 默认 Plex',
          url: runtimeCfg.defaultServerUrl
            ? normalizeServerUrl(runtimeCfg.defaultServerUrl)
            : '',
          token: runtimeCfg.defaultToken,
          machineIdentifier: 'docker-env',
          username: 'Plex',
          useProxy: Boolean(runtimeCfg.proxyEnabled),
          lastUsedAt: Date.now(),
        };
        profiles = [envProfile, ...profiles];
        if (!activeId) {
          activeId = envProfileId;
        }
      }
    }

    // Only auto-login when active_profile_id was explicitly persisted (rememberCredentials = true)
    const activeProfile = activeId
      ? profiles.find((p) => p.id === activeId) || null
      : null;

    const preferences: AppPreferences = {
      ...DEFAULT_PREFERENCES,
      ...(savedPrefs || {}),
    };

    set({
      hydrated: true,
      profiles,
      activeProfileId: activeProfile?.id || null,
      activeProfile,
      client: activeProfile ? createPlexClient(activeProfile) : null,
      watchHistory: Array.isArray(savedHistory) ? savedHistory : [],
      preferences,
    });

    if (activeProfile) {
      get().loadServerData();
    }
  },

  loginWithProfile: async (profile, rememberCredentials) => {
    if (rememberCredentials) {
      await get().saveAndActivateProfile(profile);
      return;
    }

    // Temporary session-only login: do NOT persist credentials or active_profile_id to storage!
    await persistentStorage.removeItem('active_profile_id');
    set({
      activeProfileId: profile.id,
      activeProfile: { ...profile, lastUsedAt: Date.now() },
      client: createPlexClient(profile),
      libraries: [],
      favoriteIds: new Set(),
      playlistSession: null,
      activeTab: 'discover',
    });

    await get().loadServerData();
  },

  saveAndActivateProfile: async (profile) => {
    const current = get().profiles;
    const filtered = current.filter((p) => p.id !== profile.id);
    const updatedProfile: PlexServerProfile = { ...profile, lastUsedAt: Date.now() };
    const nextProfiles = [updatedProfile, ...filtered];

    await Promise.all([
      persistentStorage.setItem('profiles', nextProfiles),
      persistentStorage.setItem('active_profile_id', updatedProfile.id),
    ]);

    set({
      profiles: nextProfiles,
      activeProfileId: updatedProfile.id,
      activeProfile: updatedProfile,
      client: createPlexClient(updatedProfile),
      libraries: [],
      favoriteIds: new Set(),
      playlistSession: null,
      activeTab: 'discover',
    });

    await get().loadServerData();
  },

  switchProfile: async (profileId) => {
    const target = get().profiles.find((p) => p.id === profileId);
    if (!target) return;
    await get().saveAndActivateProfile(target);
    get().showToast(`已切换到 ${target.name}`);
  },

  deleteProfile: async (profileId) => {
    const nextProfiles = get().profiles.filter((p) => p.id !== profileId);
    const wasActive = get().activeProfileId === profileId;
    const nextActive = wasActive ? nextProfiles[0] || null : get().activeProfile;

    await Promise.all([
      persistentStorage.setItem('profiles', nextProfiles),
      nextActive
        ? persistentStorage.setItem('active_profile_id', nextActive.id)
        : persistentStorage.removeItem('active_profile_id'),
    ]);

    set({
      profiles: nextProfiles,
      activeProfileId: nextActive?.id || null,
      activeProfile: nextActive,
      client: nextActive ? createPlexClient(nextActive) : null,
      libraries: wasActive ? [] : get().libraries,
      favoriteIds: wasActive ? new Set() : get().favoriteIds,
      playlistSession: null,
    });

    if (wasActive && nextActive) {
      await get().loadServerData();
    }
  },

  disconnectCurrent: async () => {
    // Only disconnects active session — keeps saved profiles intact so user never loses login credentials!
    await persistentStorage.removeItem('active_profile_id');
    set({
      activeProfileId: null,
      activeProfile: null,
      client: null,
      libraries: [],
      favoriteIds: new Set(),
      playlistSession: null,
    });
  },

  loadServerData: async () => {
    const client = get().client;
    if (!client) return;
    set({ librariesLoading: true });
    try {
      const [libraries, favIds] = await Promise.all([
        client.getLibraries(),
        client.getFavoriteIds().catch(() => new Set<string>()),
      ]);
      // Clean up stale selectedLibraryIds that don't belong to this server
      const validIds = new Set(libraries.map((l) => l.id));
      const currentSelected = get().preferences.selectedLibraryIds.filter((id) => validIds.has(id));
      set((state) => ({
        libraries,
        favoriteIds: favIds,
        librariesLoading: false,
        preferences: {
          ...state.preferences,
          selectedLibraryIds: currentSelected,
        },
      }));
    } catch (err: any) {
      set({ librariesLoading: false });
      get().showToast(err?.message || '加载片库失败，请检查服务器连接');
    }
  },

  updatePreferences: async (patch) => {
    const next = { ...get().preferences, ...patch };
    set({ preferences: next });
    await persistentStorage.setItem('preferences', next);
  },

  toggleLibraryVisibility: async (libId) => {
    const profile = get().activeProfile;
    const key = makeLibraryKey(profile, libId);
    const hidden = new Set(get().preferences.hiddenLibraryKeys || []);
    if (hidden.has(key)) {
      hidden.delete(key);
    } else {
      hidden.add(key);
    }
    // Also remove from selectedLibraryIds if hidden
    const nextSelected = get().preferences.selectedLibraryIds.filter((id) =>
      hidden.has(makeLibraryKey(profile, id)) ? false : true
    );
    await get().updatePreferences({
      hiddenLibraryKeys: Array.from(hidden),
      selectedLibraryIds: nextSelected,
    });
  },

  setAllLibrariesVisibility: async (visible) => {
    const profile = get().activeProfile;
    const libs = get().libraries;
    const hidden = new Set(get().preferences.hiddenLibraryKeys || []);
    for (const lib of libs) {
      const key = makeLibraryKey(profile, lib.id);
      if (visible) hidden.delete(key);
      else hidden.add(key);
    }
    await get().updatePreferences({
      hiddenLibraryKeys: Array.from(hidden),
      selectedLibraryIds: visible ? get().preferences.selectedLibraryIds : [],
    });
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setFeedMode: (mode) => set({ feedMode: mode }),

  toggleFavorite: async (itemId) => {
    const client = get().client;
    if (!client) return;
    const isCurrentlyFav = get().favoriteIds.has(itemId);

    // Optimistic UI update
    const nextFavs = new Set(get().favoriteIds);
    if (isCurrentlyFav) nextFavs.delete(itemId);
    else nextFavs.add(itemId);
    set({ favoriteIds: nextFavs });

    try {
      await client.toggleFavorite(itemId, isCurrentlyFav);
      get().showToast(isCurrentlyFav ? '已取消收藏' : '已加入 Plex 收藏列表');
    } catch (err: any) {
      // Revert on failure
      set({ favoriteIds: get().favoriteIds });
      const reverted = new Set(get().favoriteIds);
      if (isCurrentlyFav) reverted.add(itemId);
      else reverted.delete(itemId);
      set({ favoriteIds: reverted });
      get().showToast(err?.message || '收藏同步失败');
    }
  },

  openPlaylist: (session) => set({ playlistSession: session }),
  closePlaylist: () => set({ playlistSession: null }),

  recordWatchProgress: (item, positionSec, durationSec) => {
    const profile = get().activeProfile;
    if (!profile || positionSec < 1.5) return;

    const ep = parseEpisodeInfo(item);
    const isSeries = Boolean(ep);
    const entryKey = isSeries
      ? `${profile.id}::series::${ep!.seriesKey}`
      : `${profile.id}::video::${item.id}`;

    const entry: WatchHistoryEntry = {
      entryKey,
      serverId: profile.id,
      isSeries,
      seriesKey: ep?.seriesKey,
      seriesTitle: ep?.seriesTitle || item.title,
      episodeCode: ep?.fullCode,
      season: ep?.season,
      episode: ep?.episode,
      item,
      positionSec: Math.floor(positionSec),
      durationSec: Math.floor(durationSec || item.durationMs / 1000 || 0),
      updatedAt: Date.now(),
    };

    const existing = get().watchHistory;
    const next = [entry, ...existing.filter((h) => h.entryKey !== entryKey)].slice(0, 120);
    set({ watchHistory: next });
    persistentStorage.setItem('watch_history', next).catch(() => {});
  },

  removeHistoryEntry: async (entryKey) => {
    const next = get().watchHistory.filter((h) => h.entryKey !== entryKey);
    set({ watchHistory: next });
    await persistentStorage.setItem('watch_history', next);
  },

  clearWatchHistory: async () => {
    const profileId = get().activeProfile?.id;
    const next = profileId
      ? get().watchHistory.filter((h) => h.serverId !== profileId)
      : [];
    set({ watchHistory: next });
    await persistentStorage.setItem('watch_history', next);
    get().showToast('已清空当前服务器的观看历史');
  },

  setPureMode: (value) => set({ isPureMode: value }),
  togglePureMode: () => {
    const next = !get().isPureMode;
    set({ isPureMode: next });
    get().showToast(next ? '已开启清屏模式（不挡字幕）' : '已退出清屏模式');
  },

  setFullscreen: (value) => set({ isFullscreen: value }),

  toggleFullscreen: async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };

    const currentlyDomFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    const nextState = !get().isFullscreen;

    try {
      if (nextState && !currentlyDomFs) {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen();
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
        }
      } else if (!nextState && currentlyDomFs) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      }
    } catch {
      // On Android WebView / iOS Safari where DOM Fullscreen API may reject,
      // we still toggle immersive UI fullscreen cleanly!
    }

    set({ isFullscreen: nextState });
  },

  showToast: (msg) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastMessage: msg });
    toastTimer = setTimeout(() => {
      set({ toastMessage: null });
    }, 2400);
  },
}));
