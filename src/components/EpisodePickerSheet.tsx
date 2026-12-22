import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, Check, Layers, Loader2, Play, X } from 'lucide-react';
import { PlexVideoItem } from '../types/plex';
import { parseEpisodeInfo } from '../utils/episodeParser';

interface EpisodePickerSheetProps {
  isOpen: boolean;
  loading: boolean;
  seriesTitle: string;
  episodes: PlexVideoItem[];
  currentItemId: string;
  onSelectEpisode: (episode: PlexVideoItem, globalIndex: number, allEpisodes: PlexVideoItem[]) => void;
  onClose: () => void;
}

const CHUNK_SIZE = 30;

export const EpisodePickerSheet: React.FC<EpisodePickerSheetProps> = ({
  isOpen,
  loading,
  seriesTitle,
  episodes,
  currentItemId,
  onSelectEpisode,
  onClose,
}) => {
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [selectedChunk, setSelectedChunk] = useState<number>(0);
  const [descending, setDescending] = useState(false);

  // Annotate episodes with parsed season & episode numbers
  const annotated = useMemo(() => {
    return episodes.map((item, idx) => {
      const parsed = parseEpisodeInfo(item);
      return {
        item,
        globalIndex: idx,
        season: parsed?.season || 1,
        episodeNum: parsed?.episode ?? idx + 1,
        label: parsed ? parsed.episodeLabel : `E${String(idx + 1).padStart(2, '0')}`,
        fullCode: parsed?.fullCode || `E${String(idx + 1).padStart(2, '0')}`,
      };
    });
  }, [episodes]);

  const seasons = useMemo(() => {
    const set = new Set<number>();
    annotated.forEach((e) => set.add(e.season));
    return Array.from(set).sort((a, b) => a - b);
  }, [annotated]);

  // Auto-focus current episode's season and chunk whenever opened
  useEffect(() => {
    if (!isOpen || annotated.length === 0) return;
    const current = annotated.find((e) => e.item.id === currentItemId) || annotated[0];
    setSelectedSeason(current.season);
    const seasonList = annotated.filter((e) => e.season === current.season);
    const idxInSeason = Math.max(
      0,
      seasonList.findIndex((e) => e.item.id === current.item.id)
    );
    setSelectedChunk(Math.floor(idxInSeason / CHUNK_SIZE));
  }, [isOpen, currentItemId, annotated]);

  const seasonEpisodes = useMemo(() => {
    const filtered = annotated.filter((e) => e.season === selectedSeason);
    return descending ? [...filtered].reverse() : filtered;
  }, [annotated, selectedSeason, descending]);

  const chunkCount = Math.ceil(seasonEpisodes.length / CHUNK_SIZE);

  const visibleEpisodes = useMemo(() => {
    if (chunkCount <= 1) return seasonEpisodes;
    const safeChunk = Math.min(selectedChunk, chunkCount - 1);
    return seasonEpisodes.slice(safeChunk * CHUNK_SIZE, (safeChunk + 1) * CHUNK_SIZE);
  }, [seasonEpisodes, chunkCount, selectedChunk]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm flex items-end md:items-center justify-center"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#121216] border-t md:border border-white/10 rounded-t-3xl md:rounded-3xl p-5 space-y-4 max-h-[78dvh] flex flex-col safe-bottom shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#E5A00D] shrink-0" />
              <h3 className="text-base font-bold text-white truncate">{seriesTitle}</h3>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {loading ? '正在检索全集列表...' : `共 ${episodes.length} 集 · 点击集数立即切换并顺序连播`}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDescending((d) => !d);
                setSelectedChunk(0);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-zinc-300 flex items-center gap-1"
            >
              <ArrowDownUp className="w-3 h-3 text-[#E5A00D]" />
              {descending ? '倒序' : '正序'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/15 text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Season Tabs */}
        {!loading && seasons.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {seasons.map((s) => {
              const active = s === selectedSeason;
              const label = `第 ${s} 季 (S${String(s).padStart(2, '0')})`;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setSelectedSeason(s);
                    setSelectedChunk(0);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                    active
                      ? 'bg-[#E5A00D] text-black'
                      : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}

        {/* Range Chunk Tabs for 30+ episode short dramas */}
        {!loading && chunkCount > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {Array.from({ length: chunkCount }).map((_, idx) => {
              const slice = seasonEpisodes.slice(idx * CHUNK_SIZE, (idx + 1) * CHUNK_SIZE);
              const firstNum = slice[0]?.episodeNum ?? idx * CHUNK_SIZE + 1;
              const lastNum = slice[slice.length - 1]?.episodeNum ?? firstNum;
              const active = idx === selectedChunk;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedChunk(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold whitespace-nowrap border transition ${
                    active
                      ? 'bg-[#E5A00D]/20 border-[#E5A00D]/60 text-[#FBBF24]'
                      : 'bg-black/40 border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  {firstNum}-{lastNum}
                </button>
              );
            })}
          </div>
        )}

        {/* Episode Grid */}
        <div className="flex-1 overflow-y-auto pr-0.5">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-zinc-400">
              <Loader2 className="w-7 h-7 text-[#E5A00D] animate-spin" />
              <span className="text-xs">正在匹配同剧集文件 (Sxx.Exx)...</span>
            </div>
          ) : visibleEpisodes.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">未找到其他分集</div>
          ) : (
            <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
              {visibleEpisodes.map((entry) => {
                const isCurrent = entry.item.id === currentItemId;
                const isWatched = entry.item.viewCount > 0;
                return (
                  <button
                    key={entry.item.id}
                    type="button"
                    onClick={() => onSelectEpisode(entry.item, entry.globalIndex, episodes)}
                    title={entry.item.fileName || entry.item.title}
                    className={`relative h-11 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-1 border transition active:scale-95 ${
                      isCurrent
                        ? 'bg-[#E5A00D] text-black border-[#E5A00D] shadow-md shadow-amber-500/25'
                        : 'bg-white/[0.04] hover:bg-white/[0.1] text-zinc-200 border-white/10'
                    }`}
                  >
                    {isCurrent && <Play className="w-3 h-3 fill-black shrink-0" />}
                    <span>{entry.label}</span>
                    {!isCurrent && isWatched && (
                      <span
                        title="已观看"
                        className="absolute top-1 right-1 text-emerald-400"
                      >
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
