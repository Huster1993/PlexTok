import React, { useMemo, useState } from 'react';
import {
  Clock,
  Film,
  History,
  Layers,
  Loader2,
  Play,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { WatchHistoryEntry } from '../types/plex';
import { formatRelativeDate, formatSeconds } from '../utils/format';

export const HistoryPage: React.FC = () => {
  const {
    client,
    activeProfile,
    watchHistory,
    removeHistoryEntry,
    clearWatchHistory,
    openPlaylist,
    showToast,
  } = useAppStore();

  const [filter, setFilter] = useState<'all' | 'series'>('all');
  const [resumingKey, setResumingKey] = useState<string | null>(null);

  const entries = useMemo(() => {
    if (!activeProfile) return [];
    return watchHistory.filter((h) => {
      if (h.serverId !== activeProfile.id) return false;
      if (filter === 'series' && !h.isSeries) return false;
      return true;
    });
  }, [watchHistory, activeProfile, filter]);

  const handleResume = async (entry: WatchHistoryEntry) => {
    if (!client) return;
    setResumingKey(entry.entryKey);
    try {
      if (entry.isSeries) {
        const res = await client.getSeriesEpisodes(entry.item);
        const all = res.episodes.length > 0 ? res.episodes : [entry.item];
        const idx = Math.max(
          0,
          all.findIndex((e) => e.id === entry.item.id)
        );
        // If near the very end (< 3s left), restart episode or move cleanly; otherwise seek to exact second
        const nearEnd =
          entry.durationSec > 10 && entry.positionSec >= entry.durationSec - 3;
        openPlaylist({
          title: res.seriesTitle || entry.seriesTitle,
          subtitle: `续播 ${entry.episodeCode || ''} · 共 ${all.length} 集`,
          items: all,
          startIndex: idx,
          initialSeekSec: nearEnd ? 0 : entry.positionSec,
        });
      } else {
        const nearEnd =
          entry.durationSec > 10 && entry.positionSec >= entry.durationSec - 3;
        openPlaylist({
          title: entry.item.title,
          subtitle: '继续观看',
          items: [entry.item],
          startIndex: 0,
          initialSeekSec: nearEnd ? 0 : entry.positionSec,
        });
      }
    } catch (err: any) {
      showToast(err?.message || '续播加载失败');
    } finally {
      setResumingKey(null);
    }
  };

  if (!client) return null;

  return (
    <div className="h-full w-full flex flex-col bg-[#09090B] text-white safe-top">
      {/* Header */}
      <div className="shrink-0 border-b border-white/10 px-4 py-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-[#E5A00D]" />
          <h1 className="text-base font-bold">在追与观看历史</h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex bg-zinc-900 p-0.5 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                filter === 'all' ? 'bg-[#E5A00D] text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              全部
            </button>
            <button
              type="button"
              onClick={() => setFilter('series')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                filter === 'series'
                  ? 'bg-[#E5A00D] text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              在追短剧
            </button>
          </div>

          {entries.length > 0 && (
            <button
              type="button"
              onClick={clearWatchHistory}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-red-500/15 text-zinc-400 hover:text-red-400 text-xs font-semibold flex items-center gap-1 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清空
            </button>
          )}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto p-4 pb-24 md:pb-8">
        {entries.length === 0 ? (
          <div className="py-24 text-center space-y-2.5 text-zinc-500">
            <Clock className="w-12 h-12 mx-auto opacity-35" />
            <p className="text-sm font-semibold text-zinc-400">
              {filter === 'series' ? '还没有在追的短剧记录' : '还没有观看历史'}
            </p>
            <p className="text-xs text-zinc-500">
              播放任意短剧或视频超过 2 秒后会自动记忆集数与秒数，下次一键续播
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-w-6xl">
            {entries.map((entry) => {
              const thumb =
                entry.item.demoThumbUrl ||
                client.getThumbUrl(entry.item.thumbPath, 320, 440);
              const pct =
                entry.durationSec > 0
                  ? Math.min(100, Math.round((entry.positionSec / entry.durationSec) * 100))
                  : 0;
              const isBusy = resumingKey === entry.entryKey;

              return (
                <div
                  key={entry.entryKey}
                  className="group relative flex items-center gap-3.5 p-3 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800/90 border border-white/5 hover:border-[#E5A00D]/40 transition"
                >
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleResume(entry)}
                    className="flex-1 flex items-center gap-3.5 text-left min-w-0"
                  >
                    {/* Poster Thumbnail with Progress Bar */}
                    <div className="relative w-16 h-22 aspect-[3/4] rounded-xl bg-black overflow-hidden shrink-0 flex items-center justify-center border border-white/10">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt=""
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition"
                        />
                      ) : (
                        <Film className="w-6 h-6 text-zinc-700" />
                      )}
                      <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                        {isBusy ? (
                          <Loader2 className="w-5 h-5 text-[#E5A00D] animate-spin" />
                        ) : (
                          <Play className="w-6 h-6 text-white fill-white" />
                        )}
                      </div>
                      {pct > 0 && (
                        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                          <div
                            className="h-full bg-[#E5A00D]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>

                    {/* Text Details */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5">
                        {entry.isSeries ? (
                          <span className="px-1.5 py-0.5 rounded bg-[#E5A00D]/20 border border-[#E5A00D]/40 text-[#FBBF24] text-[10px] font-bold flex items-center gap-1">
                            <Layers className="w-2.5 h-2.5" />
                            短剧
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 text-[10px] font-semibold">
                            单集
                          </span>
                        )}
                        <span className="text-[10px] text-zinc-500">
                          {formatRelativeDate(Math.floor(entry.updatedAt / 1000))}
                        </span>
                      </div>

                      <div className="text-sm font-bold text-white truncate">
                        {entry.seriesTitle}
                      </div>

                      <div className="text-xs text-amber-300/90 font-medium truncate">
                        {entry.episodeCode ? `看到 ${entry.episodeCode} · ` : '观看至 '}
                        <span className="font-mono">
                          {formatSeconds(entry.positionSec)}
                          {entry.durationSec > 0
                            ? ` / ${formatSeconds(entry.durationSec)}`
                            : ''}
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => removeHistoryEntry(entry.entryKey)}
                    title="移除该记录"
                    className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 shrink-0 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
