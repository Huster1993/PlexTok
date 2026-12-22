import React, { useMemo, useState } from 'react';
import { Film, Layers, Loader2, Play, Search as SearchIcon, X } from 'lucide-react';
import { makeLibraryKey, useAppStore } from '../store/useAppStore';
import { PlexVideoItem } from '../types/plex';
import { groupVideosBySeries } from '../utils/episodeParser';
import { formatDurationMs } from '../utils/format';

export const SearchPage: React.FC = () => {
  const {
    client,
    activeProfile,
    libraries,
    preferences,
    updatePreferences,
    openPlaylist,
    showToast,
  } = useAppStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlexVideoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const visibleLibraryIds = useMemo(() => {
    const hidden = new Set(preferences.hiddenLibraryKeys || []);
    return libraries
      .filter((lib) => !hidden.has(makeLibraryKey(activeProfile, lib.id)))
      .map((lib) => lib.id);
  }, [libraries, preferences.hiddenLibraryKeys, activeProfile]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!client || !query.trim()) return;
    if (visibleLibraryIds.length === 0) {
      setHasSearched(true);
      setResults([]);
      return;
    }
    setLoading(true);
    setHasSearched(true);
    try {
      const items = await client.searchVideos(query.trim(), visibleLibraryIds);
      setResults(items);
    } catch (err: any) {
      showToast(err?.message || '搜索失败');
    } finally {
      setLoading(false);
    }
  };

  const displayUnits = useMemo(() => {
    if (!preferences.groupSeriesInFolders) {
      return results.map((item, idx) => ({
        kind: 'single' as const,
        item,
        originalIndex: idx,
      }));
    }
    return groupVideosBySeries(results);
  }, [results, preferences.groupSeriesInFolders]);

  if (!client) return null;

  return (
    <div className="h-full w-full flex flex-col bg-[#09090B] text-white safe-top">
      <div className="shrink-0 p-4 border-b border-white/10">
        <form onSubmit={handleSearch} className="relative flex items-center gap-2 max-w-2xl">
          <div className="relative flex-1">
            <SearchIcon className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索 Plex 视频标题、剧集或关键词..."
              className="w-full bg-zinc-900 border border-white/10 rounded-xl pl-10 pr-9 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#E5A00D]"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                  setHasSearched(false);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-4 py-2.5 rounded-xl bg-[#E5A00D] text-black text-xs font-bold disabled:opacity-40 shrink-0"
          >
            搜索
          </button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto p-4 pb-24 md:pb-8">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="w-7 h-7 text-[#E5A00D] animate-spin" />
            <span className="text-xs">正在搜索 Plex 片库...</span>
          </div>
        ) : !hasSearched ? (
          <div className="py-20 text-center text-zinc-500 space-y-2">
            <SearchIcon className="w-10 h-10 mx-auto opacity-30" />
            <p className="text-xs">输入关键词即可快速搜索全库视频并点播</p>
          </div>
        ) : results.length === 0 ? (
          <div className="py-20 text-center text-zinc-500 space-y-2">
            <Film className="w-10 h-10 mx-auto opacity-30" />
            <p className="text-sm">未找到与 “{query}” 匹配的视频</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-zinc-400">
                共找到 {results.length} 个视频
                {preferences.groupSeriesInFolders && displayUnits.length !== results.length
                  ? `（已聚合为 ${displayUnits.length} 项）`
                  : ''}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updatePreferences({
                      groupSeriesInFolders: !preferences.groupSeriesInFolders,
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 transition ${
                    preferences.groupSeriesInFolders
                      ? 'bg-[#E5A00D]/20 border-[#E5A00D]/50 text-[#FBBF24]'
                      : 'bg-white/5 border-white/10 text-zinc-400'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  按剧聚合
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openPlaylist({
                      title: `搜索：${query}`,
                      subtitle: `${results.length} 个视频`,
                      items: results,
                      startIndex: 0,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#E5A00D]/20 text-[#FBBF24] text-xs font-bold flex items-center gap-1"
                >
                  <Play className="w-3 h-3 fill-current" />
                  播放全部
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {displayUnits.map((unit) => {
                if (unit.kind === 'series') {
                  const cover = unit.coverItem;
                  const thumb =
                    cover.demoThumbUrl || client.getThumbUrl(cover.thumbPath, 400, 600);
                  return (
                    <button
                      key={`search-series-${unit.seriesKey}`}
                      type="button"
                      onClick={() =>
                        openPlaylist({
                          title: unit.seriesTitle,
                          subtitle: `全 ${unit.episodes.length} 集 · 顺序连播`,
                          items: unit.episodes,
                          startIndex: 0,
                        })
                      }
                      className="group relative aspect-[3/4] rounded-2xl bg-zinc-900 border border-[#E5A00D]/35 hover:border-[#E5A00D] overflow-hidden text-left transition"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={unit.seriesTitle}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#E5A00D]/40">
                          <Layers className="w-10 h-10" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#E5A00D] text-black text-[10px] font-black flex items-center gap-1">
                        <Layers className="w-2.5 h-2.5" />共 {unit.episodes.length} 集
                      </span>
                      <div className="absolute inset-x-0 bottom-0 p-2.5">
                        <div className="text-xs sm:text-sm font-black text-white line-clamp-2">
                          {unit.seriesTitle}
                        </div>
                        {cover.sectionTitle && (
                          <div className="text-[10px] text-amber-300/80 mt-0.5 truncate">
                            {cover.sectionTitle}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                }

                const video = unit.item;
                const idx = unit.originalIndex;
                const thumb =
                  video.demoThumbUrl || client.getThumbUrl(video.thumbPath, 400, 600);
                return (
                  <button
                    key={video.id}
                    type="button"
                    onClick={() =>
                      openPlaylist({
                        title: `搜索：${query}`,
                        subtitle: `${results.length} 个视频`,
                        items: results,
                        startIndex: idx,
                      })
                    }
                    className="group relative aspect-[3/4] rounded-2xl bg-zinc-900 border border-white/5 hover:border-[#E5A00D]/50 overflow-hidden text-left transition"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={video.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-700">
                        <Film className="w-10 h-10" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                    {video.durationMs > 0 && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-mono text-white">
                        {formatDurationMs(video.durationMs)}
                      </span>
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-2.5">
                      <div className="text-xs font-bold text-white line-clamp-2">{video.title}</div>
                      {video.sectionTitle && (
                        <div className="text-[10px] text-amber-300/80 mt-0.5 truncate">
                          {video.sectionTitle}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
