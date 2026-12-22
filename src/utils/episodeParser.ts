import { PlexVideoItem } from '../types/plex';

export interface ParsedEpisodeInfo {
  seriesKey: string;
  seriesTitle: string;
  season: number;
  episode: number;
  seasonLabel: string;
  episodeLabel: string;
  fullCode: string;
}

function cleanSeriesTitle(raw: string): string {
  return raw
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/[\s._-]+$/g, '')
    .replace(/[._]+/g, ' ')
    .trim();
}

function normalizeSeriesKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\s._\-·:：!！?？'"“”‘’()（）[\]【】]/g, '')
    .trim();
}

export function getParentDir(filePath?: string): string | null {
  if (!filePath) return null;
  const normalized = filePath.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  if (idx <= 0) return null;
  return normalized.slice(0, idx);
}

/**
 * Parses episode metadata from filenames like:
 * - "文件名.S01.E01.mp4" / "文件名.S01E01.1080p.mp4" / "文件名_s1_e12.mkv"
 * - "文件名.EP01.mp4" / "文件名 第01集.mp4"
 * - Native Plex episode fields (grandparentTitle, parentIndex, index)
 * - Pure numeric filenames inside a drama folder ("/media/短剧名/01.mp4")
 */
export function parseEpisodeInfo(item: PlexVideoItem): ParsedEpisodeInfo | null {
  const candidates = [
    item.fileName,
    item.originalTitle,
    item.title,
  ].filter(Boolean) as string[];

  // 1. Priority: explicit Sxx.Exx or SxxExx pattern in filename or title
  for (const raw of candidates) {
    const noExt = raw.replace(/\.[a-z0-9]{2,5}$/i, '').trim();

    // Matches "文件名.S01.E01", "文件名 S01E01", "文件名_S1_EP02", etc.
    const seMatch = noExt.match(
      /^(.*?)[\s._-]*[Ss](\d{1,2})[\s._-]*[Ee][Pp]?(\d{1,4})(?:[\s._-]|$)/
    );
    if (seMatch) {
      const prefix = cleanSeriesTitle(seMatch[1]);
      const parentFolderName = cleanSeriesTitle(
        getParentDir(item.filePath)?.split('/').pop() || ''
      );
      const seriesTitle =
        prefix || item.grandparentTitle || parentFolderName || '当前剧集';
      const season = Math.max(1, parseInt(seMatch[2], 10));
      const episode = Math.max(1, parseInt(seMatch[3], 10));
      const seasonLabel = `S${String(season).padStart(2, '0')}`;
      const episodeLabel = `E${String(episode).padStart(2, '0')}`;
      return {
        seriesKey: normalizeSeriesKey(seriesTitle),
        seriesTitle,
        season,
        episode,
        seasonLabel,
        episodeLabel,
        fullCode: `${seasonLabel}${episodeLabel}`,
      };
    }
  }

  // 2. Priority: "文件名.E01" / "文件名.EP01" / "文件名 第01集"
  for (const raw of candidates) {
    const noExt = raw.replace(/\.[a-z0-9]{2,5}$/i, '').trim();
    const epOnlyMatch = noExt.match(
      /^(.*?)[\s._-]+(?:[Ee][Pp]?(\d{1,4})|第\s*(\d{1,4})\s*[集话期])(?:[\s._-]|$)/
    );
    if (epOnlyMatch) {
      const prefix = cleanSeriesTitle(epOnlyMatch[1]);
      const parentFolderName = cleanSeriesTitle(
        getParentDir(item.filePath)?.split('/').pop() || ''
      );
      const seriesTitle =
        prefix || item.grandparentTitle || parentFolderName || '当前剧集';
      const episode = Math.max(1, parseInt(epOnlyMatch[2] || epOnlyMatch[3], 10));
      const season = item.parentIndex && item.parentIndex > 0 ? item.parentIndex : 1;
      const seasonLabel = `S${String(season).padStart(2, '0')}`;
      const episodeLabel = `E${String(episode).padStart(2, '0')}`;
      return {
        seriesKey: normalizeSeriesKey(seriesTitle),
        seriesTitle,
        season,
        episode,
        seasonLabel,
        episodeLabel,
        fullCode: `${seasonLabel}${episodeLabel}`,
      };
    }
  }

  // 3. Priority: Native Plex TV episode metadata
  if (item.type === 'episode' && item.index !== undefined) {
    const seriesTitle =
      item.grandparentTitle ||
      cleanSeriesTitle(getParentDir(item.filePath)?.split('/').pop() || '') ||
      '当前剧集';
    const season = item.parentIndex && item.parentIndex > 0 ? item.parentIndex : 1;
    const episode = Math.max(1, item.index);
    const seasonLabel = `S${String(season).padStart(2, '0')}`;
    const episodeLabel = `E${String(episode).padStart(2, '0')}`;
    return {
      seriesKey: normalizeSeriesKey(seriesTitle),
      seriesTitle,
      season,
      episode,
      seasonLabel,
      episodeLabel,
      fullCode: `${seasonLabel}${episodeLabel}`,
    };
  }

  // 4. Fallback: pure numeric filename like "01.mp4" / "第12集.mp4" inside a named folder
  if (item.fileName) {
    const noExt = item.fileName.replace(/\.[a-z0-9]{2,5}$/i, '').trim();
    const numMatch = noExt.match(/^(?:[Ee][Pp]?|第)?\s*0*(\d{1,4})\s*(?:[集话期])?$/);
    const parentDir = getParentDir(item.filePath);
    const folderName = parentDir ? cleanSeriesTitle(parentDir.split('/').pop() || '') : '';
    if (numMatch && folderName) {
      const seasonMatch = folderName.match(/[Ss](?:eason)?\s*(\d{1,2})$/i);
      const season = seasonMatch ? Math.max(1, parseInt(seasonMatch[1], 10)) : 1;
      const episode = Math.max(1, parseInt(numMatch[1], 10));
      const seasonLabel = `S${String(season).padStart(2, '0')}`;
      const episodeLabel = `E${String(episode).padStart(2, '0')}`;
      return {
        seriesKey: normalizeSeriesKey(folderName),
        seriesTitle: folderName,
        season,
        episode,
        seasonLabel,
        episodeLabel,
        fullCode: `${seasonLabel}${episodeLabel}`,
      };
    }
  }

  return null;
}

export function sortEpisodes(items: PlexVideoItem[]): PlexVideoItem[] {
  return [...items].sort((a, b) => {
    const pa = parseEpisodeInfo(a);
    const pb = parseEpisodeInfo(b);
    if (pa && pb) {
      if (pa.season !== pb.season) return pa.season - pb.season;
      if (pa.episode !== pb.episode) return pa.episode - pb.episode;
    }
    const nameA = a.fileName || a.originalTitle || a.title;
    const nameB = b.fileName || b.originalTitle || b.title;
    return nameA.localeCompare(nameB, 'zh-CN', { numeric: true });
  });
}

export type DisplayMediaUnit =
  | {
      kind: 'series';
      seriesKey: string;
      seriesTitle: string;
      episodes: PlexVideoItem[];
      coverItem: PlexVideoItem;
      seasonCount: number;
    }
  | {
      kind: 'single';
      item: PlexVideoItem;
      originalIndex: number;
    };

/**
 * Aggregates flat episode lists (e.g. 80 files named "剧名.S01.E01~E80") into
 * one clean Drama Series Card per show while keeping standalone videos intact.
 */
export function groupVideosBySeries(videos: PlexVideoItem[]): DisplayMediaUnit[] {
  const buckets = new Map<
    string,
    { title: string; items: PlexVideoItem[]; firstAppearanceIdx: number }
  >();
  const parsedByIdx: Array<ParsedEpisodeInfo | null> = videos.map((v) => parseEpisodeInfo(v));

  videos.forEach((v, idx) => {
    const ep = parsedByIdx[idx];
    if (ep && ep.seriesKey) {
      const existing = buckets.get(ep.seriesKey);
      if (existing) {
        existing.items.push(v);
      } else {
        buckets.set(ep.seriesKey, {
          title: ep.seriesTitle,
          items: [v],
          firstAppearanceIdx: idx,
        });
      }
    }
  });

  const emittedSeries = new Set<string>();
  const units: DisplayMediaUnit[] = [];

  videos.forEach((v, idx) => {
    const ep = parsedByIdx[idx];
    if (ep && ep.seriesKey) {
      const bucket = buckets.get(ep.seriesKey);
      if (bucket && bucket.items.length >= 2) {
        if (!emittedSeries.has(ep.seriesKey)) {
          emittedSeries.add(ep.seriesKey);
          const sorted = sortEpisodes(bucket.items);
          const seasons = new Set(
            sorted.map((item) => parseEpisodeInfo(item)?.season || 1)
          );
          units.push({
            kind: 'series',
            seriesKey: ep.seriesKey,
            seriesTitle: bucket.title,
            episodes: sorted,
            coverItem: sorted[0],
            seasonCount: seasons.size,
          });
        }
        return;
      }
    }
    units.push({
      kind: 'single',
      item: v,
      originalIndex: idx,
    });
  });

  return units;
}
