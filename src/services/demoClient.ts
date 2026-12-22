import {
  DurationFilter,
  FeedMode,
  FolderBrowseResult,
  OrientationFilter,
  PlexLibrary,
  PlexServerProfile,
  PlexVideoItem,
} from '../types/plex';
import { shuffleArray } from '../utils/format';
import { matchesFilters, PlexClient } from './plexClient';

export const DEMO_PROFILE: PlexServerProfile = {
  id: 'demo-local',
  name: 'PlexTok 演示服务器',
  url: 'demo://plextok',
  token: 'demo-token',
  machineIdentifier: 'demo-machine-01',
  username: 'Demo User',
  isDemo: true,
  lastUsedAt: Date.now(),
};

const DEMO_LIBRARIES: PlexLibrary[] = [
  { id: '1', title: '手机竖拍与日常', type: 'video' },
  { id: '2', title: '旅行与航拍短片', type: 'movie' },
  { id: '3', title: '收藏剧集切片', type: 'show' },
];

const nowSec = Math.floor(Date.now() / 1000);

const DEMO_VIDEOS: PlexVideoItem[] = [
  {
    id: 'demo-1',
    key: '/library/metadata/demo-1',
    title: '东京雨夜霓虹街景 · 竖拍',
    type: 'clip',
    summary: '涩谷交叉口雨夜 4K HDR 竖屏实拍片段，支持进度条任意拖拽与倍速播放。',
    year: 2026,
    rating: 9.2,
    durationMs: 15000,
    viewOffsetMs: 0,
    viewCount: 0,
    addedAt: nowSec - 3600,
    width: 1080,
    height: 1920,
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    fileName: '2026_Tokyo_Rain_Vertical.mp4',
    filePath: '/media/shorts/2026日本行/2026_Tokyo_Rain_Vertical.mp4',
    sectionId: '1',
    sectionTitle: '手机竖拍与日常',
    demoVideoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  },
  {
    id: 'demo-2',
    key: '/library/metadata/demo-2',
    title: '冰岛高地航拍延时',
    type: 'movie',
    summary: '横屏风光航拍短片，展示自适应画面比例与精准拖拽进度条。',
    year: 2025,
    rating: 8.8,
    durationMs: 60000,
    viewOffsetMs: 12000,
    viewCount: 0,
    addedAt: nowSec - 86400 * 2,
    width: 1920,
    height: 1080,
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    fileName: 'Iceland_Highlands_4K.mp4',
    filePath: '/media/travel/冰岛/Iceland_Highlands_4K.mp4',
    sectionId: '2',
    sectionTitle: '旅行与航拍短片',
    demoVideoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
  },
  {
    id: 'demo-3',
    key: '/library/metadata/demo-3',
    title: '清晨咖啡拉花慢动作',
    type: 'clip',
    summary: '咖啡馆手冲与拉花特写，演示文件夹顺序连播与红心收藏。',
    year: 2026,
    rating: 8.5,
    durationMs: 15000,
    viewOffsetMs: 0,
    viewCount: 2,
    addedAt: nowSec - 86400 * 5,
    width: 1080,
    height: 1920,
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    fileName: 'Morning_Latte_Art.mp4',
    filePath: '/media/shorts/日常记录/Morning_Latte_Art.mp4',
    sectionId: '1',
    sectionTitle: '手机竖拍与日常',
    demoVideoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  },
  {
    id: 'demo-4',
    key: '/library/metadata/demo-4',
    title: '雪山日出云海 · 航拍 02',
    type: 'movie',
    summary: '川西高海拔日照金山实拍素材，归档于旅行子文件夹内。',
    year: 2026,
    rating: 9.5,
    durationMs: 60000,
    viewOffsetMs: 0,
    viewCount: 0,
    addedAt: nowSec - 86400,
    width: 1920,
    height: 1080,
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    fileName: 'Snow_Mountain_Sunrise.mp4',
    filePath: '/media/travel/川西/Snow_Mountain_Sunrise.mp4',
    sectionId: '2',
    sectionTitle: '旅行与航拍短片',
    demoVideoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
  },
  {
    id: 'demo-5',
    key: '/library/metadata/demo-5',
    title: '星河回响.S01.E01',
    originalTitle: '星河回响.S01.E01',
    type: 'clip',
    summary: '科幻短剧演示：支持识别“文件名.S01.E01”命名并一键弹出选集抽屉。',
    year: 2026,
    rating: 9.1,
    durationMs: 15000,
    viewOffsetMs: 0,
    viewCount: 1,
    addedAt: nowSec - 86400 * 3,
    width: 1080,
    height: 1920,
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    fileName: '星河回响.S01.E01.mp4',
    filePath: '/media/shorts/星河回响/星河回响.S01.E01.mp4',
    sectionId: '3',
    sectionTitle: '收藏剧集切片',
    demoVideoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  },
  {
    id: 'demo-6',
    key: '/library/metadata/demo-6',
    title: '星河回响.S01.E02',
    originalTitle: '星河回响.S01.E02',
    type: 'clip',
    summary: '科幻短剧第 1 季第 2 集，点击底部“选集”可自由跳转季与集。',
    year: 2026,
    rating: 9.1,
    durationMs: 15000,
    viewOffsetMs: 0,
    viewCount: 0,
    addedAt: nowSec - 86400 * 3 + 60,
    width: 1080,
    height: 1920,
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    fileName: '星河回响.S01.E02.mp4',
    filePath: '/media/shorts/星河回响/星河回响.S01.E02.mp4',
    sectionId: '3',
    sectionTitle: '收藏剧集切片',
    demoVideoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  },
  {
    id: 'demo-7',
    key: '/library/metadata/demo-7',
    title: '星河回响.S01.E03',
    originalTitle: '星河回响.S01.E03',
    type: 'clip',
    summary: '科幻短剧第 1 季第 3 集。',
    year: 2026,
    rating: 9.2,
    durationMs: 15000,
    viewOffsetMs: 0,
    viewCount: 0,
    addedAt: nowSec - 86400 * 3 + 120,
    width: 1080,
    height: 1920,
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    fileName: '星河回响.S01.E03.mp4',
    filePath: '/media/shorts/星河回响/星河回响.S01.E03.mp4',
    sectionId: '3',
    sectionTitle: '收藏剧集切片',
    demoVideoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  },
  {
    id: 'demo-8',
    key: '/library/metadata/demo-8',
    title: '星河回响.S02.E01',
    originalTitle: '星河回响.S02.E01',
    type: 'clip',
    summary: '科幻短剧第 2 季第 1 集，演示多季 S01/S02 分季选集。',
    year: 2026,
    rating: 9.4,
    durationMs: 15000,
    viewOffsetMs: 0,
    viewCount: 0,
    addedAt: nowSec - 86400 * 2,
    width: 1080,
    height: 1920,
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    fileName: '星河回响.S02.E01.mp4',
    filePath: '/media/shorts/星河回响/星河回响.S02.E01.mp4',
    sectionId: '3',
    sectionTitle: '收藏剧集切片',
    demoVideoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  },
];

const DEMO_FOLDERS: Record<string, FolderBrowseResult> = {
  'root-1': {
    folders: [
      { id: 'f-jp', title: '2026 日本行', key: '/demo/folder/jp', type: 'folder', childCount: 1 },
      { id: 'f-daily', title: '日常记录', key: '/demo/folder/daily', type: 'folder', childCount: 1 },
    ],
    videos: [DEMO_VIDEOS[0]],
    totalSize: 3,
  },
  '/demo/folder/jp': {
    folders: [],
    videos: [DEMO_VIDEOS[0]],
    totalSize: 1,
  },
  '/demo/folder/daily': {
    folders: [],
    videos: [DEMO_VIDEOS[2]],
    totalSize: 1,
  },
  'root-2': {
    folders: [
      { id: 'f-iceland', title: '冰岛航拍', key: '/demo/folder/iceland', type: 'folder', childCount: 1 },
      { id: 'f-chuanxi', title: '川西雪山', key: '/demo/folder/chuanxi', type: 'folder', childCount: 1 },
    ],
    videos: [],
    totalSize: 2,
  },
  '/demo/folder/iceland': {
    folders: [],
    videos: [DEMO_VIDEOS[1]],
    totalSize: 1,
  },
  '/demo/folder/chuanxi': {
    folders: [],
    videos: [DEMO_VIDEOS[3]],
    totalSize: 1,
  },
  'root-3': {
    folders: [
      { id: 'f-show-1', title: '星河回响 (短剧)', key: '/demo/folder/show1', type: 'folder', childCount: 4 },
    ],
    videos: [],
    totalSize: 1,
  },
  '/demo/folder/show1': {
    folders: [],
    videos: [DEMO_VIDEOS[4], DEMO_VIDEOS[5], DEMO_VIDEOS[6], DEMO_VIDEOS[7]],
    totalSize: 4,
  },
};

export class DemoPlexClient extends PlexClient {
  private demoFavs = new Set<string>(['demo-1', 'demo-4']);

  constructor() {
    super(DEMO_PROFILE);
  }

  async getLibraries(): Promise<PlexLibrary[]> {
    return DEMO_LIBRARIES;
  }

  async getFolderEntries(
    sectionId: string,
    folderKey?: string | null
  ): Promise<FolderBrowseResult> {
    const lookupKey = folderKey || `root-${sectionId}`;
    return DEMO_FOLDERS[lookupKey] || { folders: [], videos: [], totalSize: 0 };
  }

  async getFeedBatch(options: {
    libraries: PlexLibrary[];
    mode: FeedMode;
    orientation: OrientationFilter;
    duration: DurationFilter;
    seenIds: Set<string>;
    page: number;
    batchSize?: number;
  }): Promise<{ items: PlexVideoItem[]; hasMore: boolean }> {
    const allowedLibs = new Set(options.libraries.map((l) => l.id));
    let list = DEMO_VIDEOS.filter(
      (v) =>
        (!v.sectionId || allowedLibs.has(v.sectionId)) &&
        matchesFilters(v, options.orientation, options.duration)
    );

    if (options.mode === 'favorites') {
      list = list.filter((v) => this.demoFavs.has(v.id));
    } else if (options.mode === 'unwatched') {
      list = list.filter((v) => v.viewCount === 0);
    } else if (options.mode === 'latest') {
      list = [...list].sort((a, b) => b.addedAt - a.addedAt);
    } else {
      list = shuffleArray(list);
    }

    return { items: list, hasMore: false };
  }

  async searchVideos(query: string): Promise<PlexVideoItem[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return DEMO_VIDEOS.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        (v.summary || '').toLowerCase().includes(q) ||
        (v.fileName || '').toLowerCase().includes(q)
    );
  }

  async getSeriesEpisodes(
    item: PlexVideoItem
  ): Promise<{ seriesTitle: string; episodes: PlexVideoItem[] }> {
    return super.getSeriesEpisodes(item, DEMO_VIDEOS);
  }

  async getFavoriteVideos(): Promise<PlexVideoItem[]> {
    return DEMO_VIDEOS.filter((v) => this.demoFavs.has(v.id));
  }

  async getFavoriteIds(): Promise<Set<string>> {
    return new Set(this.demoFavs);
  }

  async toggleFavorite(itemId: string, currentlyFavorite: boolean): Promise<boolean> {
    if (currentlyFavorite) {
      this.demoFavs.delete(itemId);
      return false;
    }
    this.demoFavs.add(itemId);
    return true;
  }
}

export function createPlexClient(profile: PlexServerProfile): PlexClient {
  if (profile.isDemo) {
    return new DemoPlexClient();
  }
  return new PlexClient(profile);
}
