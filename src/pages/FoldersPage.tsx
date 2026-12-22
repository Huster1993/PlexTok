import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Film,
  Folder,
  FolderOpen,
  FolderTree,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Play,
  RefreshCw,
  Settings,
  Shuffle,
} from 'lucide-react';
import { makeLibraryKey, useAppStore } from '../store/useAppStore';
import {
  FolderBreadcrumb,
  FolderSortMode,
  PlexFolderEntry,
  PlexVideoItem,
} from '../types/plex';
import { groupVideosBySeries } from '../utils/episodeParser';
import { formatDurationMs, shuffleArray } from '../utils/format';

export const FoldersPage: React.FC = () => {
  const {
    client,
    activeProfile,
    libraries,
    librariesLoading,
    watchHistory,
    preferences,
    updatePreferences,
    setActiveTab,
    openPlaylist,
    showToast,
  } = useAppStore();

  const visibleLibraries = useMemo(() => {
    const hidden = new Set(preferences.hiddenLibraryKeys || []);
    return libraries.filter((lib) => !hidden.has(makeLibraryKey(activeProfile, lib.id)));
  }, [libraries, preferences.hiddenLibraryKeys, activeProfile]);

  const [selectedLibId, setSelectedLibId] = useState<string>('');
  const [breadcrumbs, setBreadcrumbs] = useState<FolderBreadcrumb[]>([]);
  const [folders, setFolders] = useState<PlexFolderEntry[]>([]);
  const [videos, setVideos] = useState<PlexVideoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [recursiveLoading, setRecursiveLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pick first visible library automatically
  useEffect(() => {
    if (visibleLibraries.length > 0 && !visibleLibraries.some((l) => l.id === selectedLibId)) {
      setSelectedLibId(visibleLibraries[0].id);
      setBreadcrumbs([]);
    } else if (visibleLibraries.length === 0 && selectedLibId) {
      setSelectedLibId('');
      setBreadcrumbs([]);
      setFolders([]);
      setVideos([]);
    }
  }, [visibleLibraries, selectedLibId]);

  const currentLibrary = useMemo(
    () => visibleLibraries.find((l) => l.id === selectedLibId) || null,
    [visibleLibraries, selectedLibId]
  );

  const currentFolderKey =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].key : null;

  const currentFolderTitle =
    breadcrumbs.length > 0
      ? breadcrumbs[breadcrumbs.length - 1].title
      : currentLibrary?.title || '文件夹';

  const loadFolder = useCallback(async () => {
    if (!client || !selectedLibId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await client.getFolderEntries(
        selectedLibId,
        currentFolderKey,
        currentLibrary?.title
      );
      setFolders(res.folders);
      setVideos(res.videos);
    } catch (err: any) {
      setError(err?.message || '读取目录失败');
      setFolders([]);
      setVideos([]);
    } finally {
      setLoading(false);
    }
  }, [client, selectedLibId, currentFolderKey, currentLibrary?.title]);

  useEffect(() => {
    loadFolder();
  }, [loadFolder]);

  const sortedFolders = useMemo(() => {
    const copy = [...folders];
    copy.sort((a, b) =>
      preferences.folderSort === 'name_desc'
        ? b.title.localeCompare(a.title, 'zh-CN', { numeric: true })
        : a.title.localeCompare(b.title, 'zh-CN', { numeric: true })
    );
    return copy;
  }, [folders, preferences.folderSort]);

  const sortedVideos = useMemo(() => {
    const copy = [...videos];
    switch (preferences.folderSort) {
      case 'name_asc':
        copy.sort((a, b) =>
          (a.fileName || a.title).localeCompare(b.fileName || b.title, 'zh-CN', { numeric: true })
        );
        break;
      case 'name_desc':
        copy.sort((a, b) =>
          (b.fileName || b.title).localeCompare(a.fileName || a.title, 'zh-CN', { numeric: true })
        );
        break;
      case 'added_desc':
        copy.sort((a, b) => b.addedAt - a.addedAt);
        break;
      case 'duration_desc':
        copy.sort((a, b) => b.durationMs - a.durationMs);
        break;
    }
    return copy;
  }, [videos, preferences.folderSort]);

  const displayUnits = useMemo(() => {
    if (!preferences.groupSeriesInFolders) {
      return sortedVideos.map((item, idx) => ({
        kind: 'single' as const,
        item,
        originalIndex: idx,
      }));
    }
    return groupVideosBySeries(sortedVideos);
  }, [sortedVideos, preferences.groupSeriesInFolders]);

  const seriesHistoryMap = useMemo(() => {
    const map = new Map<string, { episodeCode?: string; itemId: string; positionSec: number }>();
    if (!activeProfile) return map;
    for (const h of watchHistory) {
      if (h.serverId === activeProfile.id && h.seriesKey && !map.has(h.seriesKey)) {
        map.set(h.seriesKey, {
          episodeCode: h.episodeCode,
          itemId: h.item.id,
          positionSec: h.positionSec,
        });
      }
    }
    return map;
  }, [watchHistory, activeProfile]);

  const openAggregatedSeries = (
    seriesTitle: string,
    seriesKey: string,
    episodes: PlexVideoItem[]
  ) => {
    const hist = seriesHistoryMap.get(seriesKey);
    let startIdx = 0;
    let seekSec: number | undefined;
    if (hist) {
      const found = episodes.findIndex((e) => e.id === hist.itemId);
      if (found >= 0) {
        startIdx = found;
        seekSec = hist.positionSec > 2 ? hist.positionSec : undefined;
      }
    }
    openPlaylist({
      title: seriesTitle,
      subtitle: `全 ${episodes.length} 集 · 顺序连播`,
      items: episodes,
      startIndex: startIdx,
      initialSeekSec: seekSec,
    });
  };

  const enterFolder = (entry: PlexFolderEntry) => {
    setBreadcrumbs((prev) => [...prev, { key: entry.key, title: entry.title }]);
  };

  const jumpBreadcrumb = (index: number) => {
    if (index < 0) {
      setBreadcrumbs([]);
    } else {
      setBreadcrumbs((prev) => prev.slice(0, index + 1));
    }
  };

  const playCurrentFolder = (startIndex = 0, shuffle = false) => {
    if (sortedVideos.length === 0) {
      showToast('当前目录没有直接视频，可点击“含子目录连播”');
      return;
    }
    const queue = shuffle ? shuffleArray(sortedVideos) : sortedVideos;
    openPlaylist({
      title: currentFolderTitle,
      subtitle: shuffle ? '文件夹随机播放' : '文件夹顺序播放',
      items: queue,
      startIndex: shuffle ? 0 : startIndex,
    });
  };

  const playRecursiveFolder = async (shuffle = false) => {
    if (!client || !selectedLibId) return;
    setRecursiveLoading(true);
    try {
      const collected = await client.collectFolderVideosRecursive(
        selectedLibId,
        currentFolderKey,
        currentLibrary?.title,
        240,
        4
      );
      if (collected.length === 0) {
        showToast('该文件夹及其子目录中未找到视频');
        return;
      }
      const queue = shuffle ? shuffleArray(collected) : collected;
      openPlaylist({
        title: `${currentFolderTitle} (含子目录)`,
        subtitle: `共 ${queue.length} 个视频`,
        items: queue,
        startIndex: 0,
      });
    } catch (err: any) {
      showToast(err?.message || '递归读取子目录失败');
    } finally {
      setRecursiveLoading(false);
    }
  };

  if (!client) return null;

  return (
    <div className="h-full w-full flex flex-col bg-[#09090B] text-white safe-top">
      {/* Sticky Header */}
      <div className="shrink-0 border-b border-white/10 bg-[#09090B]/95 backdrop-blur-xl px-4 pt-3 pb-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {breadcrumbs.length > 0 && (
              <button
                type="button"
                onClick={() => setBreadcrumbs((prev) => prev.slice(0, -1))}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <FolderOpen className="w-5 h-5 text-[#E5A00D] shrink-0" />
            <h1 className="text-base font-bold truncate">{currentFolderTitle}</h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                updatePreferences({
                  groupSeriesInFolders: !preferences.groupSeriesInFolders,
                })
              }
              title="将命名如 文件名.S01.E01 的多集短剧聚合为单张剧集卡片"
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 transition ${
                preferences.groupSeriesInFolders
                  ? 'bg-[#E5A00D]/20 border-[#E5A00D]/50 text-[#FBBF24]'
                  : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">按剧聚合</span>
            </button>

            <select
              value={preferences.folderSort}
              onChange={(e) =>
                updatePreferences({ folderSort: e.target.value as FolderSortMode })
              }
              className="bg-zinc-900 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-[#E5A00D]"
            >
              <option value="name_asc">名称 A→Z</option>
              <option value="name_desc">名称 Z→A</option>
              <option value="added_desc">最新添加</option>
              <option value="duration_desc">时长最长</option>
            </select>

            <button
              type="button"
              onClick={() =>
                updatePreferences({
                  folderViewLayout: preferences.folderViewLayout === 'grid' ? 'list' : 'grid',
                })
              }
              className="p-2 rounded-lg bg-zinc-900 border border-white/10 text-zinc-300 hover:text-white"
              title="切换网格/列表视图"
            >
              {preferences.folderViewLayout === 'grid' ? (
                <List className="w-4 h-4" />
              ) : (
                <LayoutGrid className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={loadFolder}
              className="p-2 rounded-lg bg-zinc-900 border border-white/10 text-zinc-300 hover:text-white"
              title="刷新目录"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#E5A00D]' : ''}`} />
            </button>
          </div>
        </div>

        {/* Library Selector Pills (only libraries enabled in Settings) */}
        {visibleLibraries.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {visibleLibraries.map((lib) => {
              const active = lib.id === selectedLibId;
              return (
                <button
                  key={lib.id}
                  type="button"
                  onClick={() => {
                    setSelectedLibId(lib.id);
                    setBreadcrumbs([]);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-[#E5A00D] text-black'
                      : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {lib.title}
                </button>
              );
            })}
          </div>
        )}

        {/* Breadcrumb Path */}
        {breadcrumbs.length > 0 && (
          <div className="flex items-center gap-1 text-xs text-zinc-400 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => jumpBreadcrumb(-1)}
              className="hover:text-[#E5A00D] whitespace-nowrap"
            >
              {currentLibrary?.title || '根目录'}
            </button>
            {breadcrumbs.map((bc, idx) => (
              <React.Fragment key={bc.key || idx}>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-zinc-600" />
                <button
                  type="button"
                  onClick={() => jumpBreadcrumb(idx)}
                  className={`whitespace-nowrap ${
                    idx === breadcrumbs.length - 1
                      ? 'text-white font-semibold'
                      : 'hover:text-[#E5A00D]'
                  }`}
                >
                  {bc.title}
                </button>
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Folder Playback Action Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={sortedVideos.length === 0}
            onClick={() => playCurrentFolder(0, false)}
            className="px-3.5 py-2 rounded-xl bg-[#E5A00D] hover:bg-amber-400 disabled:opacity-35 text-black text-xs font-bold flex items-center gap-1.5 transition"
          >
            <Play className="w-3.5 h-3.5 fill-black" />
            顺序播放 ({sortedVideos.length})
          </button>

          <button
            type="button"
            disabled={sortedVideos.length === 0}
            onClick={() => playCurrentFolder(0, true)}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-35 text-white text-xs font-bold flex items-center gap-1.5 transition"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#E5A00D]" />
            随机播放
          </button>

          {sortedFolders.length > 0 && (
            <button
              type="button"
              disabled={recursiveLoading}
              onClick={() => playRecursiveFolder(false)}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1.5 transition"
            >
              {recursiveLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderTree className="w-3.5 h-3.5" />
              )}
              含子目录连播
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 pb-24 md:pb-8 space-y-6">
        {loading || librariesLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="w-7 h-7 text-[#E5A00D] animate-spin" />
            <span className="text-xs">正在读取文件夹内容...</span>
          </div>
        ) : error ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-red-400">{error}</p>
            <button
              type="button"
              onClick={loadFolder}
              className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold"
            >
              重试
            </button>
          </div>
        ) : visibleLibraries.length === 0 ? (
          <div className="py-20 text-center space-y-3 text-zinc-400">
            <Folder className="w-12 h-12 mx-auto opacity-40" />
            <p className="text-sm">当前未启用任何展示的媒体库</p>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E5A00D] text-black text-xs font-bold"
            >
              <Settings className="w-3.5 h-3.5" />
              前往设置勾选媒体库
            </button>
          </div>
        ) : sortedFolders.length === 0 && sortedVideos.length === 0 ? (
          <div className="py-20 text-center space-y-2 text-zinc-500">
            <Folder className="w-12 h-12 mx-auto opacity-40" />
            <p className="text-sm">该目录为空</p>
          </div>
        ) : (
          <>
            {/* Subfolders Section */}
            {sortedFolders.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  子文件夹 ({sortedFolders.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {sortedFolders.map((folder) => {
                    const thumb = client.getThumbUrl(folder.thumbPath, 160, 160);
                    return (
                      <button
                        key={folder.key}
                        type="button"
                        onClick={() => enterFolder(folder)}
                        className="group flex items-center gap-3 p-3 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800/90 border border-white/5 hover:border-[#E5A00D]/40 transition text-left"
                      >
                        <div className="w-12 h-12 rounded-xl bg-[#E5A00D]/15 text-[#E5A00D] flex items-center justify-center shrink-0 overflow-hidden">
                          {thumb ? (
                            <img src={thumb} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <Folder className="w-6 h-6" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-white truncate group-hover:text-[#FBBF24] transition">
                            {folder.title}
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            {folder.childCount !== undefined
                              ? `${folder.childCount} 项`
                              : folder.type === 'show'
                                ? '剧集目录'
                                : '文件夹'}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-white shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Videos / Aggregated Drama Series Section */}
            {sortedVideos.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  {preferences.groupSeriesInFolders && displayUnits.length !== sortedVideos.length
                    ? `短剧合集与视频 (${displayUnits.length} 项 · 共 ${sortedVideos.length} 集)`
                    : `目录内视频 (${sortedVideos.length})`}
                </h2>

                {preferences.folderViewLayout === 'grid' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                    {displayUnits.map((unit) => {
                      if (unit.kind === 'series') {
                        const cover = unit.coverItem;
                        const thumb =
                          cover.demoThumbUrl || client.getThumbUrl(cover.thumbPath, 400, 600);
                        const hist = seriesHistoryMap.get(unit.seriesKey);
                        return (
                          <button
                            key={`series-${unit.seriesKey}`}
                            type="button"
                            onClick={() =>
                              openAggregatedSeries(
                                unit.seriesTitle,
                                unit.seriesKey,
                                unit.episodes
                              )
                            }
                            className="group relative aspect-[3/4] rounded-2xl bg-zinc-900 border border-[#E5A00D]/35 hover:border-[#E5A00D] overflow-hidden text-left transition shadow-lg"
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={unit.seriesTitle}
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-[#E5A00D]/40">
                                <Layers className="w-10 h-10" />
                              </div>
                            )}

                            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />

                            <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
                              <span className="px-2 py-0.5 rounded-md bg-[#E5A00D] text-black text-[10px] font-black flex items-center gap-1">
                                <Layers className="w-2.5 h-2.5" />共 {unit.episodes.length} 集
                              </span>
                              {unit.seasonCount > 1 && (
                                <span className="px-1.5 py-0.5 rounded bg-black/75 text-amber-300 text-[10px] font-bold">
                                  {unit.seasonCount} 季
                                </span>
                              )}
                            </div>

                            <div className="absolute inset-x-0 bottom-0 p-2.5 space-y-1">
                              {hist?.episodeCode ? (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-[10px] font-bold">
                                  续播 {hist.episodeCode}
                                </span>
                              ) : (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-white/15 text-zinc-200 text-[10px] font-semibold">
                                  点击从第1集连播
                                </span>
                              )}
                              <div className="text-xs sm:text-sm font-black text-white line-clamp-2 leading-snug">
                                {unit.seriesTitle}
                              </div>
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
                          onClick={() => playCurrentFolder(idx, false)}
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
                            <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-zinc-700">
                              <Film className="w-10 h-10" />
                            </div>
                          )}

                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

                          {/* Top badges */}
                          <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
                            {video.viewCount === 0 ? (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/80 text-black text-[10px] font-bold">
                                未看
                              </span>
                            ) : (
                              <span />
                            )}
                            {video.durationMs > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">
                                {formatDurationMs(video.durationMs)}
                              </span>
                            )}
                          </div>

                          {/* Bottom title */}
                          <div className="absolute inset-x-0 bottom-0 p-2.5 space-y-0.5">
                            <div className="text-xs font-bold text-white line-clamp-2 leading-snug">
                              {video.title}
                            </div>
                            {video.fileName && (
                              <div className="text-[10px] text-zinc-400 truncate font-mono">
                                {video.fileName}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {displayUnits.map((unit) => {
                      if (unit.kind === 'series') {
                        const cover = unit.coverItem;
                        const thumb =
                          cover.demoThumbUrl || client.getThumbUrl(cover.thumbPath, 240, 160);
                        const hist = seriesHistoryMap.get(unit.seriesKey);
                        return (
                          <button
                            key={`series-list-${unit.seriesKey}`}
                            type="button"
                            onClick={() =>
                              openAggregatedSeries(
                                unit.seriesTitle,
                                unit.seriesKey,
                                unit.episodes
                              )
                            }
                            className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 border border-[#E5A00D]/30 hover:border-[#E5A00D] transition text-left"
                          >
                            <div className="relative w-20 h-14 rounded-xl bg-black overflow-hidden shrink-0 flex items-center justify-center">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt=""
                                  loading="lazy"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Layers className="w-5 h-5 text-[#E5A00D]" />
                              )}
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#E5A00D] text-[9px] font-black text-black">
                                {unit.episodes.length}集
                              </span>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-bold text-white truncate">
                                {unit.seriesTitle}
                              </div>
                              <div className="text-[11px] text-amber-300/90 mt-0.5">
                                {hist?.episodeCode
                                  ? `上次看到 ${hist.episodeCode} · 点击续播`
                                  : `共 ${unit.episodes.length} 集 · 点击从第 1 集播放`}
                              </div>
                            </div>
                            <Play className="w-4 h-4 text-[#E5A00D] shrink-0 mr-1" />
                          </button>
                        );
                      }

                      const video = unit.item;
                      const idx = unit.originalIndex;
                      const thumb =
                        video.demoThumbUrl || client.getThumbUrl(video.thumbPath, 240, 160);
                      return (
                        <button
                          key={video.id}
                          type="button"
                          onClick={() => playCurrentFolder(idx, false)}
                          className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800/90 border border-white/5 hover:border-[#E5A00D]/40 transition text-left"
                        >
                          <div className="relative w-20 h-14 rounded-xl bg-black overflow-hidden shrink-0 flex items-center justify-center">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt=""
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Film className="w-5 h-5 text-zinc-600" />
                            )}
                            {video.durationMs > 0 && (
                              <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono text-white">
                                {formatDurationMs(video.durationMs)}
                              </span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {video.title}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate font-mono mt-0.5">
                              {video.fileName || video.filePath || ''}
                            </div>
                          </div>
                          <Play className="w-4 h-4 text-[#E5A00D] shrink-0 mr-1" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};
