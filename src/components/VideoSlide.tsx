import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  ChevronRight,
  Eye,
  EyeOff,
  FastForward,
  FileVideo,
  FolderOpen,
  Gauge,
  Heart,
  Info,
  Layers,
  Loader2,
  Maximize,
  Minimize,
  MoreHorizontal,
  Play,
  PlayCircle,
  RefreshCw,
  Rewind,
  Tv,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { PlexClient } from '../services/plexClient';
import { useAppStore } from '../store/useAppStore';
import { PlexVideoItem, VideoFitMode } from '../types/plex';
import { parseEpisodeInfo } from '../utils/episodeParser';
import { formatDurationMs, formatRelativeDate, formatSeconds } from '../utils/format';
import { EpisodePickerSheet } from './EpisodePickerSheet';
import { ProgressScrubber } from './ProgressScrubber';

export interface ActiveSlideMediaBridge {
  play: () => void;
  pause: () => void;
  seekBy: (deltaSec: number) => void;
  seekTo: (targetSec: number) => void;
}

interface VideoSlideProps {
  item: PlexVideoItem;
  client: PlexClient;
  contextItems: PlexVideoItem[];
  isActive: boolean;
  preloadMode: 'auto' | 'metadata' | 'none';
  initialSeekSec?: number;
  onEnded: () => void;
  onPlayingStateChange?: (playing: boolean) => void;
  onFirstReady?: () => void;
  onRegisterBridge?: (bridge: ActiveSlideMediaBridge | null) => void;
  onJumpToContextIndex?: (index: number) => void;
  bottomOffsetClass?: string;
}

export const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0];
const AUTO_HIDE_DELAY_MS = 3500;

export const VideoSlide: React.FC<VideoSlideProps> = ({
  item,
  client,
  contextItems,
  isActive,
  preloadMode,
  initialSeekSec,
  onEnded,
  onPlayingStateChange,
  onFirstReady,
  onRegisterBridge,
  onJumpToContextIndex,
  bottomOffsetClass = 'pb-20',
}) => {
  const {
    activeProfile,
    favoriteIds,
    toggleFavorite,
    watchHistory,
    recordWatchProgress,
    preferences,
    updatePreferences,
    isFullscreen,
    toggleFullscreen,
    isPureMode,
    togglePureMode,
    playlistSession,
    openPlaylist,
    showToast,
  } = useAppStore();

  const isFavorite = favoriteIds.has(item.id);
  const episodeInfo = useMemo(() => parseEpisodeInfo(item), [item]);

  // Check if user has prior watch history for this short drama series
  const seriesHistory = useMemo(() => {
    if (!episodeInfo || !activeProfile) return null;
    return (
      watchHistory.find(
        (h) => h.serverId === activeProfile.id && h.seriesKey === episodeInfo.seriesKey
      ) || null
    );
  }, [watchHistory, activeProfile, episodeInfo]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const timelineTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastHistorySaveRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasFirstFrame, setHasFirstFrame] = useState(false);
  const [isUserPaused, setIsUserPaused] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [duration, setDuration] = useState<number>(() =>
    item.durationMs > 0 ? item.durationMs / 1000 : 0
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [bufferedTime, setBufferedTime] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Horizontal gesture scrub state
  const [gestureSeekTime, setGestureSeekTime] = useState<number | null>(null);
  const gestureSeekStartSec = useRef(0);
  const isHorizontalSeeking = useRef(false);

  // Auto-fade controls state (prevents blocking hardcoded subtitles)
  const [isIdleHidden, setIsIdleHidden] = useState(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [usingHls, setUsingHls] = useState<boolean>(preferences.playbackMode === 'hls');
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const [showInfoSheet, setShowInfoSheet] = useState(false);
  const [bingeLoading, setBingeLoading] = useState(false);

  // Episode Picker state
  const [showEpisodeSheet, setShowEpisodeSheet] = useState(false);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [seriesTitle, setSeriesTitle] = useState('');
  const [seriesEpisodes, setSeriesEpisodes] = useState<PlexVideoItem[]>([]);

  const [isBoost3x, setIsBoost3x] = useState(false);
  const [seekBadge, setSeekBadge] = useState<{ label: string; dir: 'fwd' | 'rev' } | null>(null);
  const [hearts, setHearts] = useState<Array<{ id: number; x: number; y: number; rot: number }>>([]);

  // Gesture refs
  const pointerDownPos = useRef<{ x: number; y: number; time: number } | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const singleTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapInfo = useRef<{ time: number; x: number }>({ time: 0, x: 0 });
  const seekBadgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasAppliedInitialSeek = useRef(false);

  const posterUrl = item.demoThumbUrl || client.getThumbUrl(item.thumbPath, 720, 1280);
  const isContentVertical = item.height > 0 && item.width > 0 ? item.height >= item.width : false;

  const [isViewportLandscape, setIsViewportLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );

  useEffect(() => {
    const onResize = () => setIsViewportLandscape(window.innerWidth > window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    setUsingHls(preferences.playbackMode === 'hls');
  }, [preferences.playbackMode, item.id]);

  // Auto-hide controls timer management
  const wakeControls = useCallback(() => {
    setIsIdleHidden(false);
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (
      isActive &&
      isPlaying &&
      preferences.autoHideControls &&
      !showSpeedMenu &&
      !showMoreMenu &&
      !showVolumePopover &&
      !showEpisodeSheet &&
      !showInfoSheet &&
      !isScrubbing
    ) {
      idleTimerRef.current = setTimeout(() => {
        setIsIdleHidden(true);
      }, AUTO_HIDE_DELAY_MS);
    }
  }, [
    isActive,
    isPlaying,
    preferences.autoHideControls,
    showSpeedMenu,
    showMoreMenu,
    showVolumePopover,
    showEpisodeSheet,
    showInfoSheet,
    isScrubbing,
  ]);

  useEffect(() => {
    wakeControls();
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [wakeControls]);

  // Attach Media Source (Direct Play or HLS via hls.js)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || preloadMode === 'none') return;

    setErrorMsg(null);
    setHasFirstFrame(false);
    hasAppliedInitialSeek.current = false;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const useHlsNow = usingHls && !item.demoVideoUrl;

    if (useHlsNow) {
      const hlsUrl = client.getHlsTranscodeUrl(item);
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: isActive ? 30 : 8,
          maxBufferLength: isActive ? 30 : 8,
        });
        hlsRef.current = hls;
        hls.loadSource(hlsUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            setErrorMsg('HLS 转码流加载失败，请点击重试或切换播放模式');
            setIsBuffering(false);
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = hlsUrl;
      } else {
        video.src = client.getDirectPlayUrl(item);
      }
    } else {
      video.src = client.getDirectPlayUrl(item);
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [item, client, preloadMode !== 'none', usingHls]);

  // Sync volume, mute, speed, and active play/pause lifecycle
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.volume = Math.max(0, Math.min(1, preferences.volume ?? 1));
    video.muted = preferences.muted || video.volume === 0;
    video.playbackRate = isBoost3x ? 3.0 : preferences.playbackSpeed;

    if (isActive) {
      setIsUserPaused(false);
      const promise = video.play();
      if (promise) {
        promise
          .then(() => {
            setIsPlaying(true);
            onPlayingStateChange?.(true);
          })
          .catch(() => {
            if (!video.muted) {
              video.muted = true;
              updatePreferences({ muted: true });
              video
                .play()
                .then(() => {
                  setIsPlaying(true);
                  onPlayingStateChange?.(true);
                })
                .catch(() => {
                  setIsPlaying(false);
                  onPlayingStateChange?.(false);
                });
            } else {
              setIsPlaying(false);
              onPlayingStateChange?.(false);
            }
          });
      }
    } else {
      if (video.currentTime > 2) {
        recordWatchProgress(item, video.currentTime, duration);
      }
      video.pause();
      setIsPlaying(false);
      setIsBuffering(false);
      setShowSpeedMenu(false);
      setShowMoreMenu(false);
      setShowVolumePopover(false);
      setShowInfoSheet(false);
      setShowEpisodeSheet(false);
    }
  }, [
    isActive,
    preferences.muted,
    preferences.volume,
    preferences.playbackSpeed,
    isBoost3x,
    updatePreferences,
  ]);

  // Periodically sync progress back to Plex server
  useEffect(() => {
    if (timelineTimerRef.current) {
      clearInterval(timelineTimerRef.current);
      timelineTimerRef.current = null;
    }
    if (!isActive || !preferences.syncTimelineToPlex) return;

    timelineTimerRef.current = setInterval(() => {
      const video = videoRef.current;
      if (video && !video.paused && video.currentTime > 1) {
        client.reportTimeline(item, video.currentTime, 'playing');
      }
    }, 10000);

    return () => {
      if (timelineTimerRef.current) clearInterval(timelineTimerRef.current);
      const video = videoRef.current;
      if (video && video.currentTime > 2) {
        recordWatchProgress(item, video.currentTime, video.duration || duration);
        if (preferences.syncTimelineToPlex) {
          client.reportTimeline(item, video.currentTime, 'stopped');
        }
      }
    };
  }, [isActive, preferences.syncTimelineToPlex, client, item, duration, recordWatchProgress]);

  const flashSeekBadge = useCallback((label: string, dir: 'fwd' | 'rev') => {
    setSeekBadge({ label, dir });
    if (seekBadgeTimer.current) clearTimeout(seekBadgeTimer.current);
    seekBadgeTimer.current = setTimeout(() => setSeekBadge(null), 700);
  }, []);

  const seekTo = useCallback(
    (targetSec: number) => {
      const video = videoRef.current;
      if (!video) return;
      const maxDur =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
      const clamped = Math.max(0, Math.min(maxDur || targetSec, targetSec));
      video.currentTime = clamped;
      setCurrentTime(clamped);
      recordWatchProgress(item, clamped, maxDur);
    },
    [duration, item, recordWatchProgress]
  );

  const seekBy = useCallback(
    (deltaSec: number) => {
      const video = videoRef.current;
      if (!video) return;
      const next = (video.currentTime || currentTime) + deltaSec;
      seekTo(next);
      flashSeekBadge(`${deltaSec > 0 ? '+' : ''}${deltaSec}s`, deltaSec >= 0 ? 'fwd' : 'rev');
    },
    [currentTime, seekTo, flashSeekBadge]
  );

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => {
        setIsPlaying(true);
        setIsUserPaused(false);
        onPlayingStateChange?.(true);
      });
    } else {
      video.pause();
      setIsPlaying(false);
      setIsUserPaused(true);
      onPlayingStateChange?.(false);
      recordWatchProgress(item, video.currentTime, video.duration || duration);
      if (preferences.syncTimelineToPlex) {
        client.reportTimeline(item, video.currentTime, 'paused');
      }
    }
  }, [
    client,
    item,
    duration,
    preferences.syncTimelineToPlex,
    onPlayingStateChange,
    recordWatchProgress,
  ]);

  // Register MediaSession bridge when active
  useEffect(() => {
    if (!isActive || !onRegisterBridge) return;
    onRegisterBridge({
      play: () => {
        videoRef.current?.play().then(() => {
          setIsPlaying(true);
          setIsUserPaused(false);
          onPlayingStateChange?.(true);
        });
      },
      pause: () => {
        videoRef.current?.pause();
        setIsPlaying(false);
        setIsUserPaused(true);
        onPlayingStateChange?.(false);
      },
      seekBy,
      seekTo,
    });
    return () => onRegisterBridge(null);
  }, [isActive, onRegisterBridge, seekBy, seekTo, onPlayingStateChange]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      wakeControls();
      if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(5);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-5);
      } else if (e.key.toLowerCase() === 'm') {
        updatePreferences({ muted: !preferences.muted });
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'c') {
        togglePureMode();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    isActive,
    seekBy,
    togglePlayPause,
    preferences.muted,
    updatePreferences,
    toggleFullscreen,
    togglePureMode,
    wakeControls,
  ]);

  const spawnHeart = (x: number, y: number) => {
    const id = Date.now() + Math.random();
    const rot = (Math.random() - 0.5) * 34;
    setHearts((prev) => [...prev, { id, x, y, rot }]);
    setTimeout(() => {
      setHearts((prev) => prev.filter((h) => h.id !== id));
    }, 900);
  };

  // Surface Pointer Gestures:
  // - Horizontal drag anywhere -> scrub progress smoothly while clearing screen text!
  // - Hold (420ms) -> 3.0x speed boost
  // - Double tap left/right -> ±10s, Double tap center -> Like
  // - Single tap bottom 20% when auto-faded -> wake controls without pausing; center tap -> Play/Pause
  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (showSpeedMenu || showMoreMenu || showVolumePopover) {
      setShowSpeedMenu(false);
      setShowMoreMenu(false);
      setShowVolumePopover(false);
      return;
    }
    isHorizontalSeeking.current = false;
    pointerDownPos.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    gestureSeekStartSec.current = videoRef.current?.currentTime || currentTime;

    longPressTimer.current = setTimeout(() => {
      if (!isHorizontalSeeking.current) {
        setIsBoost3x(true);
      }
    }, 420);
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && !pointerDownPos.current) {
      wakeControls();
      return;
    }
    const start = pointerDownPos.current;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if ((Math.abs(dx) > 12 || Math.abs(dy) > 12) && longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }

    // Activate horizontal swipe-to-seek when horizontal movement clearly dominates vertical
    if (!isBoost3x && duration > 0) {
      if (!isHorizontalSeeking.current && Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        isHorizontalSeeking.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }

      if (isHorizontalSeeking.current) {
        const rect = e.currentTarget.getBoundingClientRect();
        const seekSpan = Math.min(duration, Math.max(45, duration * 0.5));
        const delta = (dx / Math.max(240, rect.width)) * seekSpan;
        const nextTarget = Math.max(0, Math.min(duration, gestureSeekStartSec.current + delta));
        setGestureSeekTime(nextTarget);
      }
    }
  };

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }

    if (isHorizontalSeeking.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (gestureSeekTime !== null) {
        seekTo(gestureSeekTime);
      }
      isHorizontalSeeking.current = false;
      setGestureSeekTime(null);
      pointerDownPos.current = null;
      wakeControls();
      return;
    }

    if (isBoost3x) {
      setIsBoost3x(false);
      pointerDownPos.current = null;
      return;
    }

    const start = pointerDownPos.current;
    pointerDownPos.current = null;
    if (!start) return;

    const dx = Math.abs(e.clientX - start.x);
    const dy = Math.abs(e.clientY - start.y);
    if (dx > 14 || dy > 14) return;

    const now = Date.now();
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;

    if (now - lastTapInfo.current.time < 280) {
      if (singleTapTimer.current) {
        clearTimeout(singleTapTimer.current);
        singleTapTimer.current = null;
      }
      lastTapInfo.current = { time: 0, x: 0 };

      if (relX < 0.28) {
        seekBy(-10);
      } else if (relX > 0.72) {
        seekBy(10);
      } else {
        spawnHeart(e.clientX, e.clientY);
        if (!isFavorite) {
          toggleFavorite(item.id);
        }
      }
    } else {
      lastTapInfo.current = { time: now, x: e.clientX };
      singleTapTimer.current = setTimeout(() => {
        // If controls were auto-faded and user taps bottom 22% subtitle/control zone, just wake controls without pausing!
        if (isIdleHidden && !isPureMode && relY > 0.78) {
          wakeControls();
          return;
        }
        wakeControls();
        togglePlayPause();
      }, 280);
    }
  };

  const handleVideoError = () => {
    if (!usingHls && preferences.playbackMode === 'auto' && !item.demoVideoUrl) {
      setUsingHls(true);
      showToast('原画直连不兼容，已自动切换至 Plex HLS 转码播放');
      return;
    }
    setErrorMsg('视频解码或加载失败，可尝试切换播放引擎或重试');
    setIsBuffering(false);
  };

  // Hongguo-style "看全集 / 从第1集看 / 续播上次进度" handler from Discover feed
  const handleWatchFullDrama = async (mode: 'first' | 'resume' | 'current') => {
    setBingeLoading(true);
    try {
      const res = await client.getSeriesEpisodes(item, contextItems);
      const all = res.episodes;
      if (all.length === 0) return;

      let startIndex = 0;
      let seekSec: number | undefined;

      if (mode === 'resume' && seriesHistory) {
        const idx = all.findIndex((e) => e.id === seriesHistory.item.id);
        startIndex = idx >= 0 ? idx : 0;
        seekSec = seriesHistory.positionSec > 3 ? seriesHistory.positionSec : undefined;
      } else if (mode === 'current') {
        const idx = all.findIndex((e) => e.id === item.id);
        startIndex = idx >= 0 ? idx : 0;
        seekSec = currentTime > 2 ? currentTime : undefined;
      } else {
        startIndex = 0;
      }

      openPlaylist({
        title: res.seriesTitle,
        subtitle: `全 ${all.length} 集 · 顺序连播`,
        items: all,
        startIndex,
        initialSeekSec: seekSec,
      });
    } catch (err: any) {
      showToast(err?.message || '加载全集失败');
    } finally {
      setBingeLoading(false);
    }
  };

  const handleOpenEpisodes = async () => {
    setShowSpeedMenu(false);
    setShowMoreMenu(false);
    setShowVolumePopover(false);
    setShowEpisodeSheet(true);
    setEpisodesLoading(true);
    try {
      const res = await client.getSeriesEpisodes(item, contextItems);
      setSeriesTitle(res.seriesTitle);
      if (res.episodes.length <= 1 && playlistSession && contextItems.length > 1) {
        setSeriesTitle(playlistSession.title);
        setSeriesEpisodes(contextItems);
      } else {
        setSeriesEpisodes(res.episodes);
      }
    } catch (err: any) {
      showToast(err?.message || '获取剧集列表失败');
      setSeriesTitle(episodeInfo?.seriesTitle || item.title);
      setSeriesEpisodes([item]);
    } finally {
      setEpisodesLoading(false);
    }
  };

  const handleSelectEpisode = (
    chosen: PlexVideoItem,
    globalIdx: number,
    allEpisodes: PlexVideoItem[]
  ) => {
    setShowEpisodeSheet(false);
    const sameQueue =
      onJumpToContextIndex &&
      contextItems.length === allEpisodes.length &&
      contextItems.every((c, i) => c.id === allEpisodes[i].id);

    if (sameQueue && onJumpToContextIndex) {
      onJumpToContextIndex(globalIdx);
      return;
    }

    openPlaylist({
      title: seriesTitle || episodeInfo?.seriesTitle || chosen.title,
      subtitle: `全 ${allEpisodes.length} 集 · 顺序连播`,
      items: allEpisodes,
      startIndex: globalIdx,
    });
  };

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    updatePreferences({
      volume: clamped,
      muted: clamped === 0,
    });
  };

  const cycleFitMode = () => {
    const order: VideoFitMode[] = ['smart', 'contain', 'cover'];
    const labels: Record<VideoFitMode, string> = {
      smart: '智能适配',
      contain: '完整画面 (无裁剪)',
      cover: '全屏铺满',
    };
    const next = order[(order.indexOf(preferences.fitMode) + 1) % order.length];
    updatePreferences({ fitMode: next });
    showToast(`画面比例：${labels[next]}`);
  };

  const toggleStreamEngine = () => {
    const nextHls = !usingHls;
    setUsingHls(nextHls);
    setErrorMsg(null);
    showToast(nextHls ? '已切换为 HLS 转码流 (兼容 MKV/HEVC)' : '已切换为原画直连 (Direct Play)');
  };

  const objectFitClass =
    preferences.fitMode === 'cover'
      ? 'object-cover'
      : preferences.fitMode === 'contain'
        ? 'object-contain'
        : isViewportLandscape || !isContentVertical
          ? 'object-contain'
          : 'object-cover';

  const effectiveBottomClass = isFullscreen ? 'pb-3 safe-bottom' : bottomOffsetClass;
  const shouldHideOverlayChrome =
    isPureMode ||
    gestureSeekTime !== null ||
    (isIdleHidden && isPlaying && !isScrubbing);

  const displayProgressPct =
    duration > 0
      ? Math.min(
          100,
          Math.max(0, (((gestureSeekTime ?? currentTime) / duration) * 100))
        )
      : 0;

  const gestureDeltaSec =
    gestureSeekTime !== null ? Math.round(gestureSeekTime - gestureSeekStartSec.current) : 0;

  const VolumeIcon =
    preferences.muted || (preferences.volume ?? 1) === 0
      ? VolumeX
      : (preferences.volume ?? 1) < 0.5
        ? Volume1
        : Volume2;

  return (
    <div
      className="relative w-full h-full bg-black overflow-hidden select-none touch-pan-y"
      onPointerDown={handleSurfacePointerDown}
      onPointerMove={handleSurfacePointerMove}
      onPointerUp={handleSurfacePointerUp}
      onPointerCancel={() => {
        if (longPressTimer.current) clearTimeout(longPressTimer.current);
        isHorizontalSeeking.current = false;
        setGestureSeekTime(null);
        setIsBoost3x(false);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Ambient blurred backdrop for vertical videos on wide screens */}
      {posterUrl && (isViewportLandscape || !isContentVertical) && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={posterUrl}
            alt=""
            className="w-full h-full object-cover blur-3xl opacity-30 scale-110"
          />
          <div className="absolute inset-0 bg-black/45" />
        </div>
      )}

      {/* Video element */}
      <video
        ref={videoRef}
        className={`relative z-10 w-full h-full pointer-events-none ${objectFitClass}`}
        playsInline
        preload={preloadMode}
        loop={!preferences.autoPlayNext}
        muted={preferences.muted}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration) && v.duration > 0) {
            setDuration(v.duration);
          }
          if (!hasAppliedInitialSeek.current) {
            if (initialSeekSec && initialSeekSec > 1.5) {
              hasAppliedInitialSeek.current = true;
              v.currentTime = Math.min(initialSeekSec, (v.duration || initialSeekSec + 10) - 1);
            } else if (
              preferences.resumeFromPlexOffset &&
              item.viewOffsetMs > 3000 &&
              item.viewOffsetMs < item.durationMs - 5000
            ) {
              hasAppliedInitialSeek.current = true;
              v.currentTime = item.viewOffsetMs / 1000;
            }
          }
        }}
        onPlaying={() => {
          setIsPlaying(true);
          setIsBuffering(false);
          setHasFirstFrame(true);
          onPlayingStateChange?.(true);
          if (isActive) onFirstReady?.();
        }}
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={() => {
          setIsBuffering(false);
          if (isActive) onFirstReady?.();
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (!isScrubbing && gestureSeekTime === null) {
            setCurrentTime(v.currentTime);
          }
          if (v.buffered.length > 0) {
            setBufferedTime(v.buffered.end(v.buffered.length - 1));
          }
          // Throttled history persistence every 3.5 seconds while active
          const now = Date.now();
          if (isActive && v.currentTime >= 2 && now - lastHistorySaveRef.current > 3500) {
            lastHistorySaveRef.current = now;
            recordWatchProgress(item, v.currentTime, v.duration || duration);
          }
        }}
        onEnded={() => {
          if (preferences.autoPlayNext) {
            onEnded();
          }
        }}
        onError={handleVideoError}
      />

      {/* Poster before first frame */}
      {posterUrl && !hasFirstFrame && !errorMsg && (
        <img
          src={posterUrl}
          alt=""
          className={`pointer-events-none absolute inset-0 z-10 w-full h-full ${objectFitClass}`}
        />
      )}

      {/* Buffering spinner */}
      {isActive && isBuffering && !errorMsg && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="p-3.5 rounded-full bg-black/50 backdrop-blur-md">
            <Loader2 className="w-7 h-7 text-[#E5A00D] animate-spin" />
          </div>
        </div>
      )}

      {/* Paused indicator */}
      {isActive && !isPlaying && isUserPaused && !errorMsg && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="w-16 h-16 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center">
            <Play className="w-8 h-8 text-white fill-white ml-1" />
          </div>
        </div>
      )}

      {/* Horizontal Swipe-to-Seek Center HUD (Douyin style, clears bottom UI so frame is unobstructed) */}
      {gestureSeekTime !== null && duration > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-28 flex flex-col items-center z-50">
          <div className="px-5 py-3 rounded-2xl bg-black/80 backdrop-blur-xl border border-white/15 shadow-2xl flex flex-col items-center gap-2 min-w-[180px]">
            <div className="flex items-baseline gap-1.5 font-mono">
              <span className="text-xl font-black text-white">
                {formatSeconds(gestureSeekTime)}
              </span>
              <span className="text-xs text-zinc-400">/ {formatSeconds(duration)}</span>
            </div>
            <span className="text-xs font-bold text-[#E5A00D]">
              {gestureDeltaSec >= 0 ? `快进 +${gestureDeltaSec}s` : `快退 ${gestureDeltaSec}s`}
            </span>
            <div className="w-36 h-1 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full bg-[#E5A00D]"
                style={{ width: `${displayProgressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Long-press 3.0x Speed Badge */}
      {isBoost3x && (
        <div className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-40">
          <div className="px-4 py-1.5 rounded-full bg-black/75 backdrop-blur-md border border-[#E5A00D]/40 flex items-center gap-1.5 shadow-xl">
            <Zap className="w-4 h-4 text-[#E5A00D] fill-[#E5A00D]" />
            <span className="text-xs font-bold text-white">3.0x 倍速播放中</span>
          </div>
        </div>
      )}

      {/* Double-tap ±10s Seek HUD */}
      {seekBadge && (
        <div className="pointer-events-none absolute top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2 z-40">
          <div className="px-5 py-2.5 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 flex items-center gap-2 shadow-2xl">
            {seekBadge.dir === 'fwd' ? (
              <FastForward className="w-5 h-5 text-[#E5A00D]" />
            ) : (
              <Rewind className="w-5 h-5 text-[#E5A00D]" />
            )}
            <span className="text-base font-bold font-mono text-white">{seekBadge.label}</span>
          </div>
        </div>
      )}

      {/* Floating Hearts */}
      {hearts.map((h) => (
        <div
          key={h.id}
          className="pointer-events-none fixed z-50 animate-heart-pop"
          style={
            {
              left: h.x,
              top: h.y,
              '--rot': `${h.rot}deg`,
            } as React.CSSProperties
          }
        >
          <Heart className="w-20 h-20 text-rose-500 fill-rose-500 drop-shadow-[0_6px_20px_rgba(244,63,94,0.65)]" />
        </div>
      ))}

      {/* Error Overlay */}
      {errorMsg && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-zinc-950/90 px-6 text-center gap-4"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <AlertCircle className="w-12 h-12 text-amber-500" />
          <p className="text-sm text-zinc-200 max-w-xs leading-relaxed">{errorMsg}</p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleStreamEngine}
              className="px-4 py-2 rounded-xl bg-[#E5A00D] text-black text-xs font-bold"
            >
              切换为 {usingHls ? '原画直连' : 'HLS 转码'}
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                videoRef.current?.load();
                videoRef.current?.play().catch(() => {});
              }}
              className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              重试
            </button>
          </div>
        </div>
      )}

      {/* Minimalist Hairline Progress Indicator + Restore Pure Mode button when overlay is hidden */}
      {shouldHideOverlayChrome && (
        <>
          <div
            className={`pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-white/15 ${
              isFullscreen ? 'bottom-0' : 'bottom-16 md:bottom-0'
            }`}
          >
            <div
              className="h-full bg-[#E5A00D]/90 transition-all duration-150"
              style={{ width: `${displayProgressPct}%` }}
            />
          </div>

          {isPureMode && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                togglePureMode();
              }}
              title="退出清屏模式 (C)"
              className={`absolute right-3 z-40 px-2.5 py-1.5 rounded-full bg-black/45 hover:bg-black/80 border border-white/15 text-[11px] text-white/60 hover:text-white flex items-center gap-1 transition ${
                isFullscreen ? 'bottom-4' : 'bottom-20 md:bottom-4'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>显示控制</span>
            </button>
          )}
        </>
      )}

      {/* Bottom Area: Binge Banner + Metadata + Scrubber + Control Bar */}
      <div
        className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/60 to-transparent pt-12 px-4 transition-all duration-300 ${effectiveBottomClass} ${
          shouldHideOverlayChrome
            ? 'opacity-0 pointer-events-none translate-y-3'
            : 'opacity-100 translate-y-0'
        }`}
        onPointerDown={(e) => {
          e.stopPropagation();
          wakeControls();
        }}
        onPointerMove={() => wakeControls()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hongguo-style "看全集 / 从第1集看 / 续播" Banner when browsing random Discover feed */}
        {!playlistSession && episodeInfo && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {seriesHistory && seriesHistory.item.id !== item.id ? (
              <>
                <button
                  type="button"
                  disabled={bingeLoading}
                  onClick={() => handleWatchFullDrama('resume')}
                  className="px-3 py-1.5 rounded-xl bg-[#E5A00D] hover:bg-amber-400 text-black text-xs font-black flex items-center gap-1.5 shadow-lg shadow-amber-500/20 active:scale-95 transition"
                >
                  {bingeLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PlayCircle className="w-3.5 h-3.5" />
                  )}
                  <span>
                    续播《{episodeInfo.seriesTitle}》{seriesHistory.episodeCode}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={bingeLoading}
                  onClick={() => handleWatchFullDrama('first')}
                  className="px-2.5 py-1.5 rounded-xl bg-black/60 hover:bg-white/15 backdrop-blur-md border border-white/15 text-xs font-bold text-zinc-200 transition"
                >
                  看第1集
                </button>
              </>
            ) : episodeInfo.season > 1 || episodeInfo.episode > 1 ? (
              <button
                type="button"
                disabled={bingeLoading}
                onClick={() => handleWatchFullDrama('first')}
                className="px-3 py-1.5 rounded-xl bg-black/65 hover:bg-[#E5A00D] hover:text-black backdrop-blur-md border border-[#E5A00D]/50 text-[#FBBF24] text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
              >
                {bingeLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <PlayCircle className="w-3.5 h-3.5" />
                )}
                <span>看全集 · 从第 1 集开始连播</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={bingeLoading}
                onClick={() => handleWatchFullDrama('current')}
                className="px-3 py-1.5 rounded-xl bg-black/65 hover:bg-[#E5A00D] hover:text-black backdrop-blur-md border border-[#E5A00D]/50 text-[#FBBF24] text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
              >
                {bingeLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <PlayCircle className="w-3.5 h-3.5" />
                )}
                <span>进入全集顺序连播</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Title & Metadata Badges */}
        <div className="space-y-1 mb-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {episodeInfo && (
              <span className="px-2 py-0.5 rounded-md bg-[#E5A00D] text-black text-[10px] font-black font-mono">
                {episodeInfo.fullCode}
              </span>
            )}
            {item.sectionTitle && (
              <span className="px-2 py-0.5 rounded-md bg-white/15 text-zinc-200 text-[10px] font-semibold">
                {item.sectionTitle}
              </span>
            )}
            {item.viewCount === 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">
                未看
              </span>
            )}
          </div>

          <h3 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-1 drop-shadow">
            {episodeInfo ? `${episodeInfo.seriesTitle} · ${episodeInfo.fullCode}` : item.title}
          </h3>
        </div>

        {/* Always-on Progress Scrubber */}
        <ProgressScrubber
          currentTime={currentTime}
          duration={duration}
          bufferedTime={bufferedTime}
          onSeek={seekTo}
          onScrubStateChange={setIsScrubbing}
        />

        {/* Compact Bottom Control Row */}
        <div className="relative flex items-center justify-between gap-2 pt-0.5">
          {/* Left: Episode Selector Entry */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenEpisodes}
              className={`h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition active:scale-95 ${
                episodeInfo
                  ? 'bg-[#E5A00D]/20 hover:bg-[#E5A00D]/30 border-[#E5A00D]/50 text-[#FBBF24]'
                  : 'bg-white/10 hover:bg-white/15 border-white/10 text-zinc-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{episodeInfo ? `选集 · ${episodeInfo.episodeLabel}` : '选集'}</span>
            </button>
          </div>

          {/* Right: Speed (3.0x), Favorite, Volume Slider, Clear Screen, More, Fullscreen */}
          <div className="flex items-center gap-1.5">
            {/* Speed Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowSpeedMenu((s) => !s);
                  setShowMoreMenu(false);
                  setShowVolumePopover(false);
                }}
                className={`h-8 px-2.5 rounded-xl border text-xs font-mono font-bold transition active:scale-95 ${
                  preferences.playbackSpeed !== 1.0
                    ? 'bg-[#E5A00D]/20 border-[#E5A00D]/50 text-[#FBBF24]'
                    : 'bg-white/10 hover:bg-white/15 border-white/10 text-white'
                }`}
                title="播放倍速 (最高 3.0x)"
              >
                {preferences.playbackSpeed}x
              </button>

              {showSpeedMenu && (
                <div className="absolute bottom-10 right-0 z-50 bg-[#141418]/95 backdrop-blur-xl border border-white/15 rounded-2xl p-1.5 shadow-2xl flex flex-col gap-1 min-w-[76px]">
                  {[...SPEED_OPTIONS].reverse().map((spd) => {
                    const active = preferences.playbackSpeed === spd;
                    return (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => {
                          updatePreferences({ playbackSpeed: spd });
                          setShowSpeedMenu(false);
                          showToast(`播放速度：${spd}x`);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-center transition ${
                          active
                            ? 'bg-[#E5A00D] text-black'
                            : 'text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        {spd}x
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Favorite */}
            <button
              type="button"
              onClick={() => toggleFavorite(item.id)}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 flex items-center justify-center active:scale-90 transition"
              title={isFavorite ? '取消收藏' : '收藏'}
            >
              <Heart
                className={`w-4 h-4 ${
                  isFavorite ? 'text-rose-500 fill-rose-500' : 'text-white'
                }`}
              />
            </button>

            {/* Volume Control with Popover Slider */}
            <div
              className="relative"
              onMouseEnter={() => {
                if (window.matchMedia('(hover: hover)').matches) {
                  setShowVolumePopover(true);
                }
              }}
              onMouseLeave={() => {
                if (window.matchMedia('(hover: hover)').matches) {
                  setShowVolumePopover(false);
                }
              }}
            >
              <button
                type="button"
                onClick={() => updatePreferences({ muted: !preferences.muted })}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 flex items-center justify-center active:scale-90 transition"
                title={preferences.muted ? '取消静音 (M)' : '静音 / 调节音量 (M)'}
              >
                <VolumeIcon
                  className={`w-4 h-4 ${
                    preferences.muted || (preferences.volume ?? 1) === 0
                      ? 'text-rose-400'
                      : 'text-white'
                  }`}
                />
              </button>

              {showVolumePopover && (
                <div className="absolute bottom-8 right-0 pb-2 z-50">
                  <div className="bg-[#141418]/95 backdrop-blur-xl border border-white/15 rounded-2xl px-3 py-2.5 shadow-2xl flex items-center gap-2.5 w-40">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={preferences.muted ? 0 : Math.round((preferences.volume ?? 1) * 100)}
                      onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
                      className="w-full accent-[#E5A00D] cursor-pointer"
                    />
                    <span className="text-[11px] font-mono text-zinc-300 w-8 text-right">
                      {preferences.muted ? 0 : Math.round((preferences.volume ?? 1) * 100)}%
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Clear Screen Button (清屏防挡字幕) */}
            <button
              type="button"
              onClick={togglePureMode}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 flex items-center justify-center active:scale-90 transition"
              title="清屏模式：隐藏文字避免遮挡短剧字幕 (C)"
            >
              <EyeOff className="w-4 h-4 text-white" />
            </button>

            {/* More Settings Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu((m) => !m);
                  setShowSpeedMenu(false);
                  setShowVolumePopover(false);
                }}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 flex items-center justify-center active:scale-90 transition"
                title="更多画面与解码选项"
              >
                <MoreHorizontal className="w-4 h-4 text-white" />
              </button>

              {showMoreMenu && (
                <div className="absolute bottom-10 right-0 z-50 bg-[#141418]/95 backdrop-blur-xl border border-white/15 rounded-2xl p-2.5 shadow-2xl w-52 space-y-1.5">
                  {/* Touch-friendly volume slider inside More menu */}
                  <div className="px-2 py-1.5 space-y-1 border-b border-white/10">
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span>音量调节</span>
                      <span className="font-mono text-zinc-200">
                        {preferences.muted ? 0 : Math.round((preferences.volume ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={preferences.muted ? 0 : Math.round((preferences.volume ?? 1) * 100)}
                      onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
                      className="w-full accent-[#E5A00D]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      toggleStreamEngine();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-white/10 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-1.5">
                      <Gauge className="w-3.5 h-3.5 text-[#E5A00D]" />
                      播放流
                    </span>
                    <span className="text-[#FBBF24] font-bold">
                      {usingHls ? 'HLS转码' : '原画直连'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      cycleFitMode();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-white/10 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-1.5">
                      <Tv className="w-3.5 h-3.5 text-[#E5A00D]" />
                      画面比例
                    </span>
                    <span className="text-zinc-400">
                      {preferences.fitMode === 'cover'
                        ? '铺满'
                        : preferences.fitMode === 'contain'
                          ? '完整'
                          : '智能'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      updatePreferences({ autoHideControls: !preferences.autoHideControls });
                      showToast(
                        !preferences.autoHideControls
                          ? '已开启自动淡出底部文字（防挡字幕）'
                          : '已关闭自动淡出底部文字'
                      );
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-white/10 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-1.5">
                      <EyeOff className="w-3.5 h-3.5 text-[#E5A00D]" />
                      自动防挡字幕
                    </span>
                    <span
                      className={
                        preferences.autoHideControls ? 'text-emerald-400' : 'text-zinc-500'
                      }
                    >
                      {preferences.autoHideControls ? '开启' : '关闭'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowInfoSheet(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-white/10 flex items-center gap-1.5"
                  >
                    <Info className="w-3.5 h-3.5 text-[#E5A00D]" />
                    查看文件与编码详情
                  </button>
                </div>
              )}
            </div>

            {/* Fullscreen Button */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className={`w-8 h-8 rounded-xl border flex items-center justify-center active:scale-90 transition ${
                isFullscreen
                  ? 'bg-[#E5A00D] border-[#E5A00D] text-black'
                  : 'bg-white/10 hover:bg-white/15 border-white/10 text-white'
              }`}
              title={isFullscreen ? '退出全屏 (F)' : '全屏观看 (F)'}
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4" />
              ) : (
                <Maximize className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Episode Picker Bottom Sheet */}
      <EpisodePickerSheet
        isOpen={showEpisodeSheet}
        loading={episodesLoading}
        seriesTitle={seriesTitle || episodeInfo?.seriesTitle || item.title}
        episodes={seriesEpisodes}
        currentItemId={item.id}
        onSelectEpisode={handleSelectEpisode}
        onClose={() => setShowEpisodeSheet(false)}
      />

      {/* Video Details Bottom Sheet */}
      {showInfoSheet && (
        <div
          className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end justify-center"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setShowInfoSheet(false)}
        >
          <div
            className="w-full max-w-lg bg-[#141418] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl sm:mb-8 p-5 space-y-4 max-h-[75%] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-white">{item.title}</h4>
                <div className="text-xs text-zinc-400 mt-0.5">
                  {item.year ? `${item.year} · ` : ''}
                  {formatDurationMs(item.durationMs) || formatSeconds(duration)}
                  {item.addedAt ? ` · 添加于 ${formatRelativeDate(item.addedAt)}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoSheet(false)}
                className="p-1.5 rounded-full bg-white/10 text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {item.summary && (
              <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-line">
                {item.summary}
              </p>
            )}

            <div className="space-y-2 text-xs bg-black/40 rounded-2xl p-3.5 border border-white/5">
              {item.filePath && (
                <div className="flex items-start gap-2 text-zinc-300">
                  <FolderOpen className="w-4 h-4 text-[#E5A00D] shrink-0 mt-0.5" />
                  <span className="break-all font-mono text-[11px]">{item.filePath}</span>
                </div>
              )}
              <div className="flex items-center gap-2 text-zinc-400">
                <FileVideo className="w-4 h-4 text-zinc-400 shrink-0" />
                <span>
                  编码：{item.videoCodec?.toUpperCase() || '未知'} /{' '}
                  {item.audioCodec?.toUpperCase() || '未知'} · 分辨率：{item.width || '?'}×
                  {item.height || '?'} · 观看次数：{item.viewCount}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
