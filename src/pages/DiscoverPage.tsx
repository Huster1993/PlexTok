import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Filter,
  Library,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { VerticalFeed } from '../components/VerticalFeed';
import { makeLibraryKey, useAppStore } from '../store/useAppStore';
import { DurationFilter, FeedMode, OrientationFilter, PlexVideoItem } from '../types/plex';

const FEED_TABS: Array<{ id: FeedMode; label: string }> = [
  { id: 'smart', label: '推荐' },
  { id: 'unwatched', label: '未看' },
  { id: 'latest', label: '最新' },
  { id: 'shuffle', label: '随机' },
  { id: 'favorites', label: '收藏' },
];

export const DiscoverPage: React.FC = () => {
  const {
    client,
    activeProfile,
    libraries,
    librariesLoading,
    feedMode,
    setFeedMode,
    preferences,
    updatePreferences,
    isFullscreen,
    isPureMode,
    showToast,
  } = useAppStore();

  const [items, setItems] = useState<PlexVideoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [showFilters, setShowFilters] = useState(false);

  const pageRef = useRef(0);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const requestSeqRef = useRef(0);

  const visibleLibraries = useMemo(() => {
    const hidden = new Set(preferences.hiddenLibraryKeys || []);
    return libraries.filter((lib) => !hidden.has(makeLibraryKey(activeProfile, lib.id)));
  }, [libraries, preferences.hiddenLibraryKeys, activeProfile]);

  const activeLibraries = useMemo(() => {
    if (preferences.selectedLibraryIds.length === 0) return visibleLibraries;
    const set = new Set(preferences.selectedLibraryIds);
    const filtered = visibleLibraries.filter((l) => set.has(l.id));
    return filtered.length > 0 ? filtered : visibleLibraries;
  }, [visibleLibraries, preferences.selectedLibraryIds]);

  const activeFilterCount =
    (preferences.orientationFilter !== 'all' ? 1 : 0) +
    (preferences.durationFilter !== 'all' ? 1 : 0) +
    (preferences.selectedLibraryIds.length > 0 ? 1 : 0);

  const fetchBatch = useCallback(
    async (reset: boolean) => {
      if (!client) return;
      if (feedMode !== 'favorites' && activeLibraries.length === 0) return;

      const seq = ++requestSeqRef.current;
      setLoading(true);

      if (reset) {
        pageRef.current = 0;
        setItems([]);
        setHasMore(true);
      }

      try {
        const res = await client.getFeedBatch({
          libraries: activeLibraries,
          mode: feedMode,
          orientation: preferences.orientationFilter,
          duration: preferences.durationFilter,
          seenIds: feedMode === 'latest' || feedMode === 'favorites' ? new Set() : seenIdsRef.current,
          page: pageRef.current,
          batchSize: 20,
        });

        if (seq !== requestSeqRef.current) return;

        res.items.forEach((v) => seenIdsRef.current.add(v.id));
        pageRef.current += 1;

        setItems((prev) => {
          if (reset) return res.items;
          const existing = new Set(prev.map((p) => p.id));
          const deduped = res.items.filter((v) => !existing.has(v.id));
          return [...prev, ...deduped];
        });
        setHasMore(res.hasMore);
      } catch (err: any) {
        if (seq === requestSeqRef.current) {
          setHasMore(false);
          showToast(err?.message || '加载推荐流失败');
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [
      client,
      activeLibraries,
      feedMode,
      preferences.orientationFilter,
      preferences.durationFilter,
      showToast,
    ]
  );

  useEffect(() => {
    if (!client || librariesLoading) return;
    fetchBatch(true);
  }, [client, librariesLoading, fetchBatch]);

  const handleResetSeenAndRefresh = () => {
    seenIdsRef.current.clear();
    fetchBatch(true);
    showToast('已重置推荐去重缓存并刷新');
  };

  const toggleLibrarySelection = (libId: string) => {
    const current = new Set(preferences.selectedLibraryIds);
    if (current.has(libId)) current.delete(libId);
    else current.add(libId);
    updatePreferences({ selectedLibraryIds: Array.from(current) });
  };

  if (!client) return null;

  return (
    <div className="relative h-full w-full bg-black overflow-hidden">
      {/* Floating Top Bar (auto-hidden in immersive fullscreen or pure clear-screen mode) */}
      {!isFullscreen && !isPureMode && (
        <div className="absolute top-0 inset-x-0 z-40 safe-top bg-gradient-to-b from-black/85 via-black/45 to-transparent pointer-events-none">
          <div className="flex items-center justify-between px-3 h-14 pointer-events-auto">
            {/* Feed Mode Pills */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pr-2">
              {FEED_TABS.map((t) => {
                const active = feedMode === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFeedMode(t.id)}
                    className={`relative px-3 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap ${
                      active
                        ? 'text-black bg-[#E5A00D] shadow-md shadow-amber-500/20'
                        : 'text-white/75 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Right Quick Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleResetSeenAndRefresh}
                title="刷新推荐"
                className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center text-white/85 hover:text-white active:scale-90 transition"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#E5A00D]' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setShowFilters(true)}
                title="筛选片库与推荐条件"
                className="relative w-9 h-9 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center text-white/85 hover:text-white active:scale-90 transition"
              >
                <SlidersHorizontal className="w-4 h-4" />
                {activeFilterCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#E5A00D] text-black text-[10px] font-black flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Vertical Feed */}
      <VerticalFeed
        items={items}
        client={client}
        loading={loading || librariesLoading}
        hasMore={hasMore}
        onLoadMore={() => fetchBatch(false)}
        onRefresh={handleResetSeenAndRefresh}
        bottomOffsetClass="pb-20 md:pb-5"
        emptyTitle={feedMode === 'favorites' ? '还没有收藏的视频' : '当前条件下暂无视频'}
        emptyDescription={
          feedMode === 'favorites'
            ? '双击画面或点击右侧红心即可收藏到 Plex 播放列表'
            : '请检查右上角筛选条件（片库/方向/时长），或点击刷新重试'
        }
      />

      {/* Recommendation Filter Modal */}
      {showFilters && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setShowFilters(false)}
        >
          <div
            className="w-full max-w-md bg-[#121216] border-t md:border border-white/10 rounded-t-3xl md:rounded-3xl p-5 space-y-5 max-h-[82dvh] overflow-y-auto safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-[#E5A00D]" />
                <h3 className="text-base font-bold text-white">推荐筛选与片库范围</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowFilters(false)}
                className="p-1.5 rounded-full bg-white/10 text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Libraries Multi-Select */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Library className="w-3.5 h-3.5 text-[#E5A00D]" />
                  参与推荐的 Plex 片库
                </span>
                <button
                  type="button"
                  onClick={() => updatePreferences({ selectedLibraryIds: [] })}
                  className="text-[#E5A00D] hover:underline"
                >
                  全部片库
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {visibleLibraries.map((lib) => {
                  const isAll = preferences.selectedLibraryIds.length === 0;
                  const selected = isAll || preferences.selectedLibraryIds.includes(lib.id);
                  return (
                    <button
                      key={lib.id}
                      type="button"
                      onClick={() => toggleLibrarySelection(lib.id)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 ${
                        selected
                          ? 'bg-[#E5A00D]/20 border-[#E5A00D]/50 text-[#FBBF24]'
                          : 'bg-white/5 border-white/10 text-zinc-400'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" />}
                      {lib.title}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Orientation Filter */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-400">画面方向</div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'all', label: '全部方向' },
                    { id: 'vertical', label: '仅竖屏' },
                    { id: 'horizontal', label: '仅横屏' },
                  ] as Array<{ id: OrientationFilter; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updatePreferences({ orientationFilter: opt.id })}
                    className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                      preferences.orientationFilter === opt.id
                        ? 'bg-[#E5A00D] text-black border-[#E5A00D]'
                        : 'bg-white/5 text-zinc-300 border-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Duration Filter */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-400">视频时长</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'all', label: '不限时长' },
                    { id: 'short', label: '短视频 (≤3分)' },
                    { id: 'medium', label: '中等 (3-15分)' },
                    { id: 'long', label: '长视频 (>15分)' },
                  ] as Array<{ id: DurationFilter; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updatePreferences({ durationFilter: opt.id })}
                    className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                      preferences.durationFilter === opt.id
                        ? 'bg-[#E5A00D] text-black border-[#E5A00D]'
                        : 'bg-white/5 text-zinc-300 border-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Reset & Apply */}
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  updatePreferences({
                    orientationFilter: 'all',
                    durationFilter: 'all',
                    selectedLibraryIds: [],
                  });
                  seenIdsRef.current.clear();
                }}
                className="px-4 py-3 rounded-xl bg-white/5 text-zinc-300 text-xs font-bold flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                重置
              </button>
              <button
                type="button"
                onClick={() => setShowFilters(false)}
                className="flex-1 py-3 rounded-xl bg-[#E5A00D] text-black text-xs font-bold"
              >
                完成并应用
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
