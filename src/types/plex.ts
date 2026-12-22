export interface PlexServerProfile {
  id: string;
  name: string;
  url: string;
  token: string;
  machineIdentifier: string;
  username: string;
  useProxy?: boolean;
  isDemo?: boolean;
  lastUsedAt: number;
}

export interface PlexLibrary {
  id: string;
  title: string;
  type: string; // 'movie' | 'show' | 'artist' | 'photo' | 'video'
  thumb?: string;
  art?: string;
  count?: number;
}

export interface PlexVideoItem {
  id: string; // ratingKey
  key: string; // /library/metadata/{id}
  title: string;
  originalTitle?: string;
  grandparentTitle?: string; // TV Show name
  grandparentId?: string; // TV Show ratingKey
  parentTitle?: string; // Season name
  parentId?: string; // Season ratingKey
  index?: number;
  parentIndex?: number;
  type: 'movie' | 'episode' | 'clip' | string;
  summary?: string;
  year?: number;
  rating?: number;
  durationMs: number;
  viewOffsetMs: number;
  viewCount: number;
  addedAt: number; // unix timestamp (seconds)
  lastViewedAt?: number;
  width: number;
  height: number;
  container?: string;
  videoCodec?: string;
  audioCodec?: string;
  filePath?: string;
  fileName?: string;
  partKey?: string; // /library/parts/...
  thumbPath?: string;
  artPath?: string;
  sectionId?: string;
  sectionTitle?: string;
  genres?: string[];
  /** Direct URL override for demo mode */
  demoVideoUrl?: string;
  demoThumbUrl?: string;
}

export interface PlexFolderEntry {
  id: string;
  title: string;
  key: string; // e.g. /library/sections/1/folder?parent=123 or /library/metadata/456/children
  type: 'folder' | 'show' | 'season';
  thumbPath?: string;
  childCount?: number;
  year?: number;
}

export interface FolderBrowseResult {
  folders: PlexFolderEntry[];
  videos: PlexVideoItem[];
  totalSize: number;
}

export interface FolderBreadcrumb {
  key: string | null; // null = section root
  title: string;
}

export type FeedMode = 'smart' | 'unwatched' | 'latest' | 'shuffle' | 'favorites';

export type OrientationFilter = 'all' | 'vertical' | 'horizontal';

export type DurationFilter = 'all' | 'short' | 'medium' | 'long';

export type PlaybackEngineMode = 'auto' | 'direct' | 'hls';

export type VideoFitMode = 'smart' | 'cover' | 'contain';

export type FolderSortMode = 'name_asc' | 'name_desc' | 'added_desc' | 'duration_desc';

export interface WatchHistoryEntry {
  /** Unique per server + seriesKey (for drama episodes) or item.id (for standalone videos) */
  entryKey: string;
  serverId: string;
  isSeries: boolean;
  seriesKey?: string;
  seriesTitle: string;
  episodeCode?: string; // e.g. S01E12
  season?: number;
  episode?: number;
  item: PlexVideoItem;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
}

export interface AppPreferences {
  muted: boolean;
  volume: number; // 0.0 ~ 1.0
  autoPlayNext: boolean;
  playbackSpeed: number;
  playbackMode: PlaybackEngineMode;
  fitMode: VideoFitMode;
  autoHideControls: boolean; // Auto-fade bottom text/controls to avoid blocking subtitles
  groupSeriesInFolders: boolean; // Aggregate Sxx.Exx files into 1 drama card per series
  resumeFromPlexOffset: boolean;
  syncTimelineToPlex: boolean;
  orientationFilter: OrientationFilter;
  durationFilter: DurationFilter;
  selectedLibraryIds: string[]; // empty means all visible video libraries
  hiddenLibraryKeys: string[]; // libraries hidden globally from Folders, Discover & Search
  folderSort: FolderSortMode;
  folderViewLayout: 'grid' | 'list';
}

export interface PlexPinSession {
  id: number;
  code: string;
  clientIdentifier: string;
  authUrl: string;
}

export interface PlexConnectionOption {
  uri: string;
  local: boolean;
  relay: boolean;
  protocol: string;
}

export interface PlexDiscoveredServer {
  name: string;
  clientIdentifier: string;
  accessToken: string;
  owned: boolean;
  connections: PlexConnectionOption[];
}

export interface RuntimeConfig {
  defaultServerUrl?: string;
  defaultToken?: string;
  defaultServerName?: string;
  proxyEnabled?: boolean;
}

declare global {
  interface Window {
    __PLEXTOK_CONFIG__?: RuntimeConfig;
    PlexTokNative?: {
      bringToFront: () => void;
    };
  }
}
