import { Capacitor } from '@capacitor/core';
import {
  DurationFilter,
  FeedMode,
  FolderBrowseResult,
  OrientationFilter,
  PlexDiscoveredServer,
  PlexFolderEntry,
  PlexLibrary,
  PlexPinSession,
  PlexServerProfile,
  PlexVideoItem,
} from '../types/plex';
import { extractFileName, normalizeServerUrl, shuffleArray } from '../utils/format';
import { getParentDir, parseEpisodeInfo, sortEpisodes } from '../utils/episodeParser';
import { persistentStorage } from './storage';

const PLEX_PRODUCT = 'PlexTok';
const PLEX_VERSION = '0.1.0';
const FAVORITES_PLAYLIST_TITLE = 'PlexTok-Favorites';
export const PLEX_OAUTH_CALLBACK_URL = 'plextok://auth-callback';

function getPlexClientHeaders(token?: string, clientId?: string): Record<string, string> {
  const isNative = Capacitor.isNativePlatform();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Plex-Product': PLEX_PRODUCT,
    'X-Plex-Version': PLEX_VERSION,
    'X-Plex-Client-Identifier': clientId || persistentStorage.getOrCreateClientId(),
    'X-Plex-Platform': isNative ? 'Android' : 'Web',
    'X-Plex-Device': isNative ? 'PlexTok Android' : 'PlexTok Web',
  };
  if (token) {
    headers['X-Plex-Token'] = token;
  }
  return headers;
}

export function matchesFilters(
  item: PlexVideoItem,
  orientation: OrientationFilter,
  duration: DurationFilter
): boolean {
  if (orientation !== 'all' && item.width > 0 && item.height > 0) {
    const isVertical = item.height >= item.width * 0.9;
    if (orientation === 'vertical' && !isVertical) return false;
    if (orientation === 'horizontal' && isVertical) return false;
  }

  if (duration !== 'all' && item.durationMs > 0) {
    const sec = item.durationMs / 1000;
    if (duration === 'short' && sec > 180) return false;
    if (duration === 'medium' && (sec <= 180 || sec > 900)) return false;
    if (duration === 'long' && sec <= 900) return false;
  }

  return true;
}

export class PlexClient {
  readonly profile: PlexServerProfile;
  readonly clientIdentifier: string;

  constructor(profile: PlexServerProfile) {
    this.profile = profile;
    this.clientIdentifier = persistentStorage.getOrCreateClientId();
  }

  private getBaseUrl(): string {
    if (this.profile.useProxy) {
      return '/plex-proxy';
    }
    return normalizeServerUrl(this.profile.url);
  }

  private buildUrl(path: string, extraParams?: Record<string, string | number | undefined>): string {
    const base = this.getBaseUrl();
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const [pathname, existingQuery] = cleanPath.split('?');
    const params = new URLSearchParams(existingQuery || '');

    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        if (v !== undefined && v !== '') {
          params.set(k, String(v));
        }
      }
    }

    // Passing X-Plex-Token in query avoids CORS preflight issues on many Plex setups
    if (this.profile.token) {
      params.set('X-Plex-Token', this.profile.token);
    }

    const qs = params.toString();
    return `${base}${pathname}${qs ? `?${qs}` : ''}`;
  }

  private async requestJson<T = any>(
    path: string,
    options?: {
      method?: string;
      params?: Record<string, string | number | undefined>;
      signal?: AbortSignal;
    }
  ): Promise<T> {
    const url = this.buildUrl(path, options?.params);
    const res = await fetch(url, {
      method: options?.method || 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: options?.signal,
    });

    if (res.status === 401) {
      throw new Error('Plex Token 无效或已过期 (401)');
    }
    if (!res.ok) {
      throw new Error(`Plex 请求失败 (${res.status})`);
    }
    const text = await res.text();
    if (!text) return {} as T;
    return JSON.parse(text) as T;
  }

  /**
   * Static helper: test server URL + token and return server identity
   */
  static async testConnection(
    rawUrl: string,
    token: string,
    useProxy = false
  ): Promise<{ machineIdentifier: string; friendlyName: string; version: string }> {
    const base = useProxy ? '/plex-proxy' : normalizeServerUrl(rawUrl);
    if (!useProxy && !base) {
      throw new Error('请输入 Plex 服务器地址');
    }
    if (!token.trim()) {
      throw new Error('请输入 X-Plex-Token');
    }

    const testUrl = `${base}/?X-Plex-Token=${encodeURIComponent(token.trim())}`;
    let res: Response;
    try {
      res = await fetch(testUrl, {
        headers: { Accept: 'application/json' },
      });
    } catch {
      throw new Error(
        useProxy
          ? '无法通过 Docker 代理连接 Plex，请检查 PLEX_SERVER_URL 配置'
          : '无法连接到服务器，请检查地址、端口、网络或 HTTPS/HTTP 混合内容限制'
      );
    }

    if (res.status === 401) {
      throw new Error('认证失败：X-Plex-Token 无效 (401)');
    }
    if (!res.ok) {
      // Fallback to /identity if root is restricted
      const idRes = await fetch(`${base}/identity?X-Plex-Token=${encodeURIComponent(token.trim())}`, {
        headers: { Accept: 'application/json' },
      });
      if (!idRes.ok) {
        throw new Error(`连接失败，状态码: ${res.status}`);
      }
      const idData = await idRes.json();
      const mc = idData.MediaContainer || {};
      return {
        machineIdentifier: mc.machineIdentifier || mc.MachineIdentifier || 'unknown',
        friendlyName: mc.friendlyName || 'Plex Server',
        version: mc.version || '',
      };
    }

    const data = await res.json();
    const mc = data.MediaContainer || {};
    return {
      machineIdentifier: mc.machineIdentifier || mc.MachineIdentifier || 'unknown',
      friendlyName: mc.friendlyName || 'Plex Server',
      version: mc.version || '',
    };
  }

  /**
   * Plex.tv OAuth PIN Login Flow
   */
  static async createAuthPin(): Promise<PlexPinSession> {
    const clientIdentifier = persistentStorage.getOrCreateClientId();
    const res = await fetch('https://plex.tv/api/v2/pins?strong=true', {
      method: 'POST',
      headers: getPlexClientHeaders(undefined, clientIdentifier),
    });
    if (!res.ok) {
      throw new Error(`创建 Plex 授权码失败 (${res.status})`);
    }
    const data = await res.json();
    const authParams = new URLSearchParams({
      clientID: clientIdentifier,
      code: data.code,
      'context[device][product]': PLEX_PRODUCT,
    });
    if (Capacitor.isNativePlatform()) {
      authParams.set('forwardUrl', PLEX_OAUTH_CALLBACK_URL);
    }
    return {
      id: data.id,
      code: data.code,
      clientIdentifier,
      authUrl: `https://app.plex.tv/auth#?${authParams.toString()}`,
    };
  }

  static async pollAuthPin(pinId: number, clientIdentifier: string): Promise<string | null> {
    const res = await fetch(`https://plex.tv/api/v2/pins/${pinId}`, {
      headers: getPlexClientHeaders(undefined, clientIdentifier),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.authToken || null;
  }

  static async discoverServers(authToken: string): Promise<PlexDiscoveredServer[]> {
    const res = await fetch(
      'https://plex.tv/api/v2/resources?includeHttps=1&includeRelay=1&includeIPv6=0',
      {
        headers: getPlexClientHeaders(authToken),
      }
    );
    if (!res.ok) {
      throw new Error('获取 Plex 服务器列表失败');
    }
    const resources: any[] = await res.json();
    return resources
      .filter((r) => typeof r.provides === 'string' && r.provides.includes('server'))
      .map((r) => ({
        name: r.name || 'Plex Server',
        clientIdentifier: r.clientIdentifier,
        accessToken: r.accessToken || authToken,
        owned: Boolean(r.owned),
        connections: (r.connections || []).map((c: any) => ({
          uri: c.uri,
          local: Boolean(c.local),
          relay: Boolean(c.relay),
          protocol: c.protocol || 'http',
        })),
      }));
  }

  async getLibraries(): Promise<PlexLibrary[]> {
    const data = await this.requestJson('/library/sections');
    const dirs: any[] = data?.MediaContainer?.Directory || [];
    // Keep video-compatible libraries (movies, shows, home videos / other videos)
    const videoTypes = new Set(['movie', 'show', 'video']);
    const mapped = dirs
      .filter((d) => videoTypes.has(d.type))
      .map((d) => ({
        id: String(d.key),
        title: d.title || `片库 ${d.key}`,
        type: d.type,
        thumb: d.thumb,
        art: d.art,
      }));
    return mapped.length > 0
      ? mapped
      : dirs.map((d) => ({
          id: String(d.key),
          title: d.title || `片库 ${d.key}`,
          type: d.type,
          thumb: d.thumb,
          art: d.art,
        }));
  }

  /**
   * True Plex Folder Browser:
   * - Root: GET /library/sections/{sectionId}/folder
   * - Subfolder: GET {folderKey} (e.g. /library/sections/{sectionId}/folder?parent={id})
   */
  async getFolderEntries(
    sectionId: string,
    folderKey?: string | null,
    sectionTitle?: string
  ): Promise<FolderBrowseResult> {
    const path = folderKey || `/library/sections/${sectionId}/folder`;
    const data = await this.requestJson(path, {
      params: {
        'X-Plex-Container-Start': 0,
        'X-Plex-Container-Size': 500,
      },
    });

    const mc = data?.MediaContainer || {};
    const rawItems: any[] = [
      ...(Array.isArray(mc.Directory) ? mc.Directory : []),
      ...(Array.isArray(mc.Metadata) ? mc.Metadata : []),
    ];

    const folders: PlexFolderEntry[] = [];
    const videos: PlexVideoItem[] = [];
    const seenFolderKeys = new Set<string>();
    const seenVideoIds = new Set<string>();

    for (const raw of rawItems) {
      const key: string = raw.key || '';
      const hasMedia = Array.isArray(raw.Media) && raw.Media.length > 0;
      const isPlayableType = ['movie', 'episode', 'clip'].includes(raw.type);
      const isFolderPath =
        key.includes('/folder') ||
        key.endsWith('/children') ||
        raw.type === 'show' ||
        raw.type === 'season' ||
        (!raw.ratingKey && Boolean(key));

      if (hasMedia || (isPlayableType && raw.ratingKey)) {
        const mapped = this.mapVideoItem(raw, sectionId, sectionTitle);
        if (!seenVideoIds.has(mapped.id)) {
          seenVideoIds.add(mapped.id);
          videos.push(mapped);
        }
      } else if (isFolderPath && key) {
        if (!seenFolderKeys.has(key)) {
          seenFolderKeys.add(key);
          folders.push({
            id: String(raw.ratingKey || key),
            title: raw.title || '未命名文件夹',
            key,
            type: raw.type === 'show' ? 'show' : raw.type === 'season' ? 'season' : 'folder',
            thumbPath: raw.thumb,
            childCount: raw.leafCount ?? raw.childCount,
            year: raw.year,
          });
        }
      }
    }

    return {
      folders,
      videos,
      totalSize: mc.totalSize ?? rawItems.length,
    };
  }

  /**
   * Recursively collect videos inside a folder and its nested subfolders
   */
  async collectFolderVideosRecursive(
    sectionId: string,
    folderKey: string | null,
    sectionTitle?: string,
    maxVideos = 200,
    maxDepth = 4
  ): Promise<PlexVideoItem[]> {
    const collected: PlexVideoItem[] = [];
    const seenIds = new Set<string>();
    const queue: Array<{ key: string | null; depth: number }> = [{ key: folderKey, depth: 0 }];

    while (queue.length > 0 && collected.length < maxVideos) {
      const current = queue.shift()!;
      try {
        const res = await this.getFolderEntries(sectionId, current.key, sectionTitle);
        for (const v of res.videos) {
          if (!seenIds.has(v.id)) {
            seenIds.add(v.id);
            collected.push(v);
            if (collected.length >= maxVideos) break;
          }
        }
        if (current.depth < maxDepth && collected.length < maxVideos) {
          for (const f of res.folders) {
            queue.push({ key: f.key, depth: current.depth + 1 });
          }
        }
      } catch (err) {
        console.warn('[PlexClient] Failed to read subfolder', current.key, err);
      }
    }

    return collected;
  }

  /**
   * Fetch videos for a single library section with query params
   */
  private async fetchSectionVideos(
    section: PlexLibrary,
    params: Record<string, string | number | undefined>
  ): Promise<PlexVideoItem[]> {
    // For TV show libraries, type=4 fetches episodes directly so they are immediately playable in the feed!
    const queryParams: Record<string, string | number | undefined> = { ...params };
    if (section.type === 'show' && !queryParams.type) {
      queryParams.type = 4;
    }
    const data = await this.requestJson(`/library/sections/${section.id}/all`, {
      params: queryParams,
    });
    const list: any[] = data?.MediaContainer?.Metadata || [];
    return list
      .filter((item) => Array.isArray(item.Media) && item.Media.length > 0)
      .map((item) => this.mapVideoItem(item, section.id, section.title));
  }

  /**
   * Smart Multi-Library Recommendation & Discovery Feed Engine
   */
  async getFeedBatch(options: {
    libraries: PlexLibrary[];
    mode: FeedMode;
    orientation: OrientationFilter;
    duration: DurationFilter;
    seenIds: Set<string>;
    page: number;
    batchSize?: number;
  }): Promise<{ items: PlexVideoItem[]; hasMore: boolean }> {
    const {
      libraries,
      mode,
      orientation,
      duration,
      seenIds,
      page,
      batchSize = 24,
    } = options;

    if (mode === 'favorites') {
      const favItems = await this.getFavoriteVideos();
      const filtered = favItems.filter((item) => matchesFilters(item, orientation, duration));
      const start = page * batchSize;
      const slice = filtered.slice(start, start + batchSize);
      return {
        items: slice,
        hasMore: start + batchSize < filtered.length,
      };
    }

    if (libraries.length === 0) {
      return { items: [], hasMore: false };
    }

    const perLibSize = Math.max(12, Math.ceil((batchSize * 1.8) / libraries.length));

    if (mode === 'latest') {
      const start = page * perLibSize;
      const results = await Promise.all(
        libraries.map((lib) =>
          this.fetchSectionVideos(lib, {
            sort: 'addedAt:desc',
            'X-Plex-Container-Start': start,
            'X-Plex-Container-Size': perLibSize,
          }).catch(() => [] as PlexVideoItem[])
        )
      );
      const merged = results
        .flat()
        .filter((item) => !seenIds.has(item.id) && matchesFilters(item, orientation, duration))
        .sort((a, b) => b.addedAt - a.addedAt);

      return {
        items: merged.slice(0, batchSize),
        hasMore: results.some((r) => r.length >= perLibSize),
      };
    }

    if (mode === 'unwatched') {
      const results = await Promise.all(
        libraries.map((lib) =>
          this.fetchSectionVideos(lib, {
            unwatched: 1,
            sort: 'random',
            'X-Plex-Container-Start': 0,
            'X-Plex-Container-Size': perLibSize,
          }).catch(() => [] as PlexVideoItem[])
        )
      );
      const fresh = shuffleArray(
        results
          .flat()
          .filter((item) => !seenIds.has(item.id) && matchesFilters(item, orientation, duration))
      );
      return {
        items: this.diversifySequence(fresh).slice(0, batchSize),
        hasMore: fresh.length > 0,
      };
    }

    if (mode === 'shuffle') {
      const results = await Promise.all(
        libraries.map((lib) =>
          this.fetchSectionVideos(lib, {
            sort: 'random',
            'X-Plex-Container-Start': 0,
            'X-Plex-Container-Size': perLibSize * 2,
          }).catch(() => [] as PlexVideoItem[])
        )
      );
      const allFiltered = results
        .flat()
        .filter((item) => matchesFilters(item, orientation, duration));
      const unseen = allFiltered.filter((item) => !seenIds.has(item.id));
      const pool = unseen.length >= 4 ? unseen : allFiltered;
      const diversified = this.diversifySequence(shuffleArray(pool));
      return {
        items: diversified.slice(0, batchSize),
        hasMore: pool.length > 0,
      };
    }

    // mode === 'smart': Weighted multi-bucket recommendation engine!
    // Bucket A (45%): Unwatched random discovery
    // Bucket B (25%): Recently added highlights
    // Bucket C (30%): Random long-tail / rediscovery across all selected libraries
    const bucketSize = Math.max(8, Math.ceil(perLibSize * 0.75));
    const [unwatchedBatches, recentBatches, randomBatches] = await Promise.all([
      Promise.all(
        libraries.map((lib) =>
          this.fetchSectionVideos(lib, {
            unwatched: 1,
            sort: 'random',
            'X-Plex-Container-Start': 0,
            'X-Plex-Container-Size': bucketSize,
          }).catch(() => [] as PlexVideoItem[])
        )
      ),
      Promise.all(
        libraries.map((lib) =>
          this.fetchSectionVideos(lib, {
            sort: 'addedAt:desc',
            'X-Plex-Container-Start': page * 6,
            'X-Plex-Container-Size': Math.max(6, Math.ceil(bucketSize * 0.6)),
          }).catch(() => [] as PlexVideoItem[])
        )
      ),
      Promise.all(
        libraries.map((lib) =>
          this.fetchSectionVideos(lib, {
            sort: 'random',
            'X-Plex-Container-Start': 0,
            'X-Plex-Container-Size': bucketSize,
          }).catch(() => [] as PlexVideoItem[])
        )
      ),
    ]);

    const dedup = new Map<string, { item: PlexVideoItem; score: number }>();
    const nowSec = Date.now() / 1000;

    const addCandidate = (item: PlexVideoItem, baseScore: number) => {
      if (!matchesFilters(item, orientation, duration)) return;
      if (seenIds.has(item.id)) return;

      const recencyDays = Math.max(0, (nowSec - item.addedAt) / 86400);
      const recencyBonus = Math.max(0, 18 - recencyDays * 0.4);
      const unwatchedBonus = item.viewCount === 0 ? 22 : 0;
      const ratingBonus = (item.rating || 0) * 1.5;
      const jitter = Math.random() * 24;
      const totalScore = baseScore + recencyBonus + unwatchedBonus + ratingBonus + jitter;

      const existing = dedup.get(item.id);
      if (!existing || totalScore > existing.score) {
        dedup.set(item.id, { item, score: totalScore });
      }
    };

    unwatchedBatches.flat().forEach((item) => addCandidate(item, 45));
    recentBatches.flat().forEach((item) => addCandidate(item, 30));
    randomBatches.flat().forEach((item) => addCandidate(item, 20));

    let ranked = Array.from(dedup.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);

    // If user has seen everything in this sample, fall back gracefully to filtered random pool
    if (ranked.length === 0) {
      const fallback = shuffleArray(
        [...unwatchedBatches.flat(), ...randomBatches.flat(), ...recentBatches.flat()].filter(
          (item) => matchesFilters(item, orientation, duration)
        )
      );
      const uniqueFallback = Array.from(new Map(fallback.map((v) => [v.id, v])).values());
      ranked = uniqueFallback;
    }

    const diversified = this.diversifySequence(ranked);
    return {
      items: diversified.slice(0, batchSize),
      hasMore: diversified.length > 0,
    };
  }

  /**
   * Avoid back-to-back videos from the exact same parent show/folder when alternatives exist
   */
  private diversifySequence(items: PlexVideoItem[]): PlexVideoItem[] {
    if (items.length <= 2) return items;
    const pool = [...items];
    const result: PlexVideoItem[] = [pool.shift()!];

    while (pool.length > 0) {
      const last = result[result.length - 1];
      const lastGroup = last.grandparentTitle || last.sectionId || '';
      const diffIdx = pool.findIndex(
        (candidate) => (candidate.grandparentTitle || candidate.sectionId || '') !== lastGroup
      );
      if (diffIdx >= 0) {
        result.push(pool.splice(diffIdx, 1)[0]);
      } else {
        result.push(pool.shift()!);
      }
    }
    return result;
  }

  async searchVideos(query: string, sectionIds?: string[]): Promise<PlexVideoItem[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const data = await this.requestJson('/hubs/search', {
      params: {
        query: trimmed,
        limit: 100,
      },
    });
    const hubs: any[] = data?.MediaContainer?.Hub || [];
    const allowed = sectionIds && sectionIds.length > 0 ? new Set(sectionIds) : null;
    const results: PlexVideoItem[] = [];
    const seen = new Set<string>();

    for (const hub of hubs) {
      const items: any[] = hub.Metadata || [];
      for (const raw of items) {
        if (!Array.isArray(raw.Media) || raw.Media.length === 0) continue;
        const secId = raw.librarySectionID ? String(raw.librarySectionID) : undefined;
        if (allowed && secId && !allowed.has(secId)) continue;
        const mapped = this.mapVideoItem(raw, secId, raw.librarySectionTitle);
        if (!seen.has(mapped.id)) {
          seen.add(mapped.id);
          results.push(mapped);
        }
      }
    }

    return results;
  }

  /**
   * Resolve all episodes belonging to the same short drama / TV series as `item`.
   * Supports BOTH native Plex TV Shows AND flat/folder Personal Media named "文件名.S01.E01".
   */
  async getSeriesEpisodes(
    item: PlexVideoItem,
    contextItems: PlexVideoItem[] = []
  ): Promise<{ seriesTitle: string; episodes: PlexVideoItem[] }> {
    const parsed = parseEpisodeInfo(item);
    const targetDir = getParentDir(item.filePath);
    const byId = new Map<string, PlexVideoItem>();
    byId.set(item.id, item);

    const matchesCurrentSeries = (candidate: PlexVideoItem): boolean => {
      if (candidate.id === item.id) return true;
      if (item.grandparentId && candidate.grandparentId === item.grandparentId) {
        return true;
      }
      const candParsed = parseEpisodeInfo(candidate);
      if (parsed && candParsed && parsed.seriesKey && candParsed.seriesKey === parsed.seriesKey) {
        return true;
      }
      // Same folder fallback when files are organized one drama per folder
      if (targetDir && getParentDir(candidate.filePath) === targetDir && candParsed && parsed) {
        if (!parsed.seriesKey || !candParsed.seriesKey) return true;
      }
      return false;
    };

    // 1. Check items already loaded in the current playlist / folder queue
    for (const ctxItem of contextItems) {
      if (matchesCurrentSeries(ctxItem)) {
        byId.set(ctxItem.id, ctxItem);
      }
    }

    // 2. Native Plex Show: fetch allLeaves across all seasons in one request
    if (item.grandparentId) {
      try {
        const data = await this.requestJson(`/library/metadata/${item.grandparentId}/allLeaves`, {
          params: {
            'X-Plex-Container-Start': 0,
            'X-Plex-Container-Size': 500,
          },
        });
        const list: any[] = data?.MediaContainer?.Metadata || [];
        for (const raw of list) {
          if (Array.isArray(raw.Media) && raw.Media.length > 0) {
            const mapped = this.mapVideoItem(raw, item.sectionId, item.sectionTitle);
            byId.set(mapped.id, mapped);
          }
        }
      } catch {
        // ignore and continue to title/section search
      }
    } else if (item.parentId) {
      try {
        const data = await this.requestJson(`/library/metadata/${item.parentId}/children`, {
          params: {
            'X-Plex-Container-Start': 0,
            'X-Plex-Container-Size': 500,
          },
        });
        const list: any[] = data?.MediaContainer?.Metadata || [];
        for (const raw of list) {
          if (Array.isArray(raw.Media) && raw.Media.length > 0) {
            const mapped = this.mapVideoItem(raw, item.sectionId, item.sectionTitle);
            byId.set(mapped.id, mapped);
          }
        }
      } catch {
        // ignore
      }
    }

    // 3. Personal video / short drama library ("文件名.S01.E01"): query section by seriesTitle & hubs search
    if (parsed?.seriesTitle && byId.size <= 1) {
      const queries: Array<Promise<PlexVideoItem[]>> = [
        this.searchVideos(parsed.seriesTitle, item.sectionId ? [item.sectionId] : undefined).catch(
          () => []
        ),
      ];

      if (item.sectionId) {
        queries.push(
          this.requestJson(`/library/sections/${item.sectionId}/all`, {
            params: {
              title: parsed.seriesTitle,
              'X-Plex-Container-Start': 0,
              'X-Plex-Container-Size': 500,
            },
          })
            .then((d) =>
              (d?.MediaContainer?.Metadata || [])
                .filter((r: any) => Array.isArray(r.Media) && r.Media.length > 0)
                .map((r: any) => this.mapVideoItem(r, item.sectionId, item.sectionTitle))
            )
            .catch(() => [])
        );
      }

      const batches = await Promise.all(queries);
      for (const candidate of batches.flat()) {
        if (matchesCurrentSeries(candidate)) {
          byId.set(candidate.id, candidate);
        }
      }
    }

    // 4. Final fallback: scan section slice by filename/folder match if Plex title differed from filename
    if (byId.size <= 1 && item.sectionId && (parsed || targetDir)) {
      try {
        const data = await this.requestJson(`/library/sections/${item.sectionId}/all`, {
          params: {
            'X-Plex-Container-Start': 0,
            'X-Plex-Container-Size': 1000,
          },
        });
        const list: any[] = data?.MediaContainer?.Metadata || [];
        for (const raw of list) {
          if (!Array.isArray(raw.Media) || raw.Media.length === 0) continue;
          const mapped = this.mapVideoItem(raw, item.sectionId, item.sectionTitle);
          if (matchesCurrentSeries(mapped) || (targetDir && getParentDir(mapped.filePath) === targetDir)) {
            byId.set(mapped.id, mapped);
          }
        }
      } catch {
        // ignore
      }
    }

    const sorted = sortEpisodes(Array.from(byId.values()));
    const seriesTitle =
      parsed?.seriesTitle ||
      item.grandparentTitle ||
      (targetDir ? targetDir.split('/').pop() : undefined) ||
      item.title;

    return {
      seriesTitle,
      episodes: sorted,
    };
  }

  /**
   * Favorites backed by Plex Playlist (PlexTok-Favorites + backward-compat with EmbyTok's Tok-* playlists)
   */
  private async findFavoritesPlaylist(): Promise<{ ratingKey: string; title: string } | null> {
    try {
      const data = await this.requestJson('/playlists', {
        params: { playlistType: 'video' },
      });
      const playlists: any[] = data?.MediaContainer?.Metadata || [];
      const exact = playlists.find((p) => p.title === FAVORITES_PLAYLIST_TITLE);
      if (exact) return { ratingKey: String(exact.ratingKey), title: exact.title };
      const legacy = playlists.find((p) => typeof p.title === 'string' && p.title.startsWith('Tok-'));
      if (legacy) return { ratingKey: String(legacy.ratingKey), title: legacy.title };
      return null;
    } catch {
      return null;
    }
  }

  async getFavoriteVideos(): Promise<PlexVideoItem[]> {
    const playlist = await this.findFavoritesPlaylist();
    if (!playlist) return [];
    try {
      const data = await this.requestJson(`/playlists/${playlist.ratingKey}/items`, {
        params: {
          'X-Plex-Container-Start': 0,
          'X-Plex-Container-Size': 1000,
        },
      });
      const list: any[] = data?.MediaContainer?.Metadata || [];
      return list.map((raw) => this.mapVideoItem(raw)).reverse();
    } catch {
      return [];
    }
  }

  async getFavoriteIds(): Promise<Set<string>> {
    const items = await this.getFavoriteVideos();
    return new Set(items.map((v) => v.id));
  }

  async toggleFavorite(itemId: string, currentlyFavorite: boolean): Promise<boolean> {
    const playlist = await this.findFavoritesPlaylist();
    const machineId = this.profile.machineIdentifier || '1';
    const itemUri = `server://${machineId}/com.plexapp.plugins.library/library/metadata/${itemId}`;

    if (currentlyFavorite) {
      if (!playlist) return false;
      const data = await this.requestJson(`/playlists/${playlist.ratingKey}/items`, {
        params: { 'X-Plex-Container-Size': 1000 },
      });
      const entry = (data?.MediaContainer?.Metadata || []).find(
        (m: any) => String(m.ratingKey) === itemId
      );
      if (entry?.playlistItemID) {
        await this.requestJson(
          `/playlists/${playlist.ratingKey}/items/${entry.playlistItemID}`,
          { method: 'DELETE' }
        );
      }
      return false;
    } else {
      if (playlist) {
        await this.requestJson(`/playlists/${playlist.ratingKey}/items`, {
          method: 'PUT',
          params: { uri: itemUri },
        });
      } else {
        await this.requestJson('/playlists', {
          method: 'POST',
          params: {
            type: 'video',
            title: FAVORITES_PLAYLIST_TITLE,
            smart: 0,
            uri: itemUri,
          },
        });
      }
      return true;
    }
  }

  /**
   * Report playback progress back to Plex server so Unwatched & Resume stay in sync
   */
  async reportTimeline(
    item: PlexVideoItem,
    currentTimeSec: number,
    state: 'playing' | 'paused' | 'stopped'
  ): Promise<void> {
    if (this.profile.isDemo) return;
    try {
      await this.requestJson('/:/timeline', {
        params: {
          ratingKey: item.id,
          key: item.key,
          state,
          time: Math.floor(currentTimeSec * 1000),
          duration: Math.floor(item.durationMs || 0),
          'X-Plex-Client-Identifier': this.clientIdentifier,
          'X-Plex-Product': PLEX_PRODUCT,
        },
      });
    } catch {
      // Non-fatal
    }
  }

  /**
   * Direct Play URL (supports HTTP Range scrubbing natively for MP4/WebM/H.264/AAC)
   */
  getDirectPlayUrl(item: PlexVideoItem): string {
    if (item.demoVideoUrl) return item.demoVideoUrl;
    if (item.partKey) {
      return this.buildUrl(item.partKey);
    }
    return this.getHlsTranscodeUrl(item);
  }

  /**
   * Plex Universal Transcoder HLS URL (supports full seeking via hls.js for MKV/HEVC/AVI/etc.)
   */
  getHlsTranscodeUrl(item: PlexVideoItem, sessionId?: string): string {
    if (item.demoVideoUrl) return item.demoVideoUrl;
    const session = sessionId || `plextok-${item.id}-${Date.now().toString(36)}`;
    return this.buildUrl('/video/:/transcode/universal/start.m3u8', {
      path: item.key || `/library/metadata/${item.id}`,
      mediaIndex: 0,
      partIndex: 0,
      protocol: 'hls',
      fastSeek: 1,
      directPlay: 0,
      directStream: 1,
      directStreamAudio: 1,
      videoQuality: 85,
      maxVideoBitrate: 8000,
      subtitleSize: 100,
      audioBoost: 100,
      session,
      'X-Plex-Client-Identifier': this.clientIdentifier,
      'X-Plex-Product': PLEX_PRODUCT,
      'X-Plex-Platform': 'Chrome',
    });
  }

  getThumbUrl(thumbPath?: string, width = 480, height = 720): string | undefined {
    if (!thumbPath) return undefined;
    if (thumbPath.startsWith('http://') || thumbPath.startsWith('https://') || thumbPath.startsWith('data:')) {
      return thumbPath;
    }
    return this.buildUrl('/photo/:/transcode', {
      url: thumbPath,
      width,
      height,
      minSize: 1,
      upscale: 1,
    });
  }

  private mapVideoItem(raw: any, sectionId?: string, sectionTitle?: string): PlexVideoItem {
    const media = raw.Media?.[0];
    const part = media?.Part?.[0];
    const rawTitle = raw.title || extractFileName(part?.file) || '未命名视频';
    let displayTitle = rawTitle;
    if (raw.type === 'episode' && raw.index !== undefined) {
      const ep = String(raw.index).padStart(2, '0');
      displayTitle = raw.grandparentTitle
        ? `${raw.grandparentTitle} · E${ep} ${rawTitle}`
        : `E${ep} · ${rawTitle}`;
    }

    return {
      id: String(raw.ratingKey),
      key: raw.key || `/library/metadata/${raw.ratingKey}`,
      title: displayTitle,
      originalTitle: rawTitle,
      grandparentTitle: raw.grandparentTitle,
      grandparentId: raw.grandparentRatingKey ? String(raw.grandparentRatingKey) : undefined,
      parentTitle: raw.parentTitle,
      parentId: raw.parentRatingKey ? String(raw.parentRatingKey) : undefined,
      index: raw.index,
      parentIndex: raw.parentIndex,
      type: raw.type || 'movie',
      summary: raw.summary,
      year: raw.year,
      rating: raw.userRating ?? raw.rating ?? raw.audienceRating,
      durationMs: Number(raw.duration || media?.duration || 0),
      viewOffsetMs: Number(raw.viewOffset || 0),
      viewCount: Number(raw.viewCount || 0),
      addedAt: Number(raw.addedAt || 0),
      lastViewedAt: raw.lastViewedAt ? Number(raw.lastViewedAt) : undefined,
      width: Number(media?.width || 0),
      height: Number(media?.height || 0),
      container: media?.container,
      videoCodec: media?.videoCodec,
      audioCodec: media?.audioCodec,
      filePath: part?.file,
      fileName: extractFileName(part?.file),
      partKey: part?.key,
      thumbPath: raw.thumb || raw.parentThumb || raw.grandparentThumb,
      artPath: raw.art || raw.grandparentArt,
      sectionId: sectionId || (raw.librarySectionID ? String(raw.librarySectionID) : undefined),
      sectionTitle: sectionTitle || raw.librarySectionTitle,
      genres: Array.isArray(raw.Genre) ? raw.Genre.map((g: any) => g.tag).filter(Boolean) : undefined,
    };
  }
}
