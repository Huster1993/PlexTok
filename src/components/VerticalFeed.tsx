import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Film, Loader2, RefreshCw } from 'lucide-react';
import { useMediaSession } from '../hooks/useMediaSession';
import { useWakeLock } from '../hooks/useWakeLock';
import { PlexClient } from '../services/plexClient';
import { PlexVideoItem } from '../types/plex';
import { ActiveSlideMediaBridge, VideoSlide } from './VideoSlide';

interface VerticalFeedProps {
  items: PlexVideoItem[];
  client: PlexClient;
  initialIndex?: number;
  initialSeekSec?: number;
  loading?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  onRefresh?: () => void;
  onActiveIndexChange?: (index: number, item: PlexVideoItem) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  bottomOffsetClass?: string;
}

export const VerticalFeed: React.FC<VerticalFeedProps> = ({
  items,
  client,
  initialIndex = 0,
  initialSeekSec,
  loading = false,
  hasMore = false,
  onLoadMore,
  onRefresh,
  onActiveIndexChange,
  emptyTitle = '暂无可播放的视频',
  emptyDescription = '可以切换推荐模式、放宽筛选条件，或前往文件夹浏览',
  bottomOffsetClass = 'pb-20',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [isActivePlaying, setIsActivePlaying] = useState(false);
  const [activeSlideReady, setActiveSlideReady] = useState(false);
  const activeBridgeRef = useRef<ActiveSlideMediaBridge | null>(null);

  // Keep mobile/tablet screen awake while video is actively playing
  useWakeLock(isActivePlaying);

  const firstId = items[0]?.id;
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || items.length === 0) return;
    const clamped = Math.min(Math.max(0, initialIndex), items.length - 1);
    container.scrollTop = clamped * container.clientHeight;
    setActiveIndex(clamped);
    setActiveSlideReady(false);
    if (items[clamped]) {
      onActiveIndexChange?.(clamped, items[clamped]);
    }
  }, [initialIndex, firstId]);

  // Reset activeSlideReady whenever activeIndex changes, then pre-warm next 2 posters
  useEffect(() => {
    setActiveSlideReady(false);
    const preloadTargets = [items[activeIndex + 1], items[activeIndex + 2]].filter(Boolean);
    for (const nextItem of preloadTargets) {
      const thumb = nextItem.demoThumbUrl || client.getThumbUrl(nextItem.thumbPath, 720, 1280);
      if (thumb) {
        const img = new Image();
        img.src = thumb;
      }
    }
  }, [activeIndex, items, client]);

  const scrollToIndex = useCallback(
    (target: number, instant = false) => {
      const container = containerRef.current;
      if (!container || target < 0 || target >= items.length) return;
      container.scrollTo({
        top: target * container.clientHeight,
        behavior: instant ? 'auto' : 'smooth',
      });
      setActiveIndex(target);
      if (items[target]) {
        onActiveIndexChange?.(target, items[target]);
      }
    },
    [items, onActiveIndexChange]
  );

  const activeItem = items[activeIndex] || null;
  const activePoster = activeItem
    ? activeItem.demoThumbUrl || client.getThumbUrl(activeItem.thumbPath, 512, 512)
    : undefined;

  // OS Lock-screen & Bluetooth Headphone MediaSession integration
  useMediaSession({
    item: activeItem,
    posterUrl: activePoster,
    isPlaying: isActivePlaying,
    onPlay: () => activeBridgeRef.current?.play(),
    onPause: () => activeBridgeRef.current?.pause(),
    onPrevTrack: activeIndex > 0 ? () => scrollToIndex(activeIndex - 1) : undefined,
    onNextTrack:
      activeIndex < items.length - 1 ? () => scrollToIndex(activeIndex + 1) : undefined,
    onSeekBy: (delta) => activeBridgeRef.current?.seekBy(delta),
    onSeekTo: (target) => activeBridgeRef.current?.seekTo(target),
  });

  // IntersectionObserver to track visible slide accurately
  useEffect(() => {
    const container = containerRef.current;
    if (!container || items.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.7) {
            const idx = Number(entry.target.getAttribute('data-slide-index'));
            if (!Number.isNaN(idx)) {
              setActiveIndex(idx);
              if (items[idx]) {
                onActiveIndexChange?.(idx, items[idx]);
              }
              if (hasMore && !loading && onLoadMore && idx >= items.length - 4) {
                onLoadMore();
              }
            }
          }
        }
      },
      { root: container, threshold: 0.75 }
    );

    const nodes = container.querySelectorAll('[data-slide-index]');
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [items, hasMore, loading, onLoadMore, onActiveIndexChange]);

  // Keyboard Up/Down navigation for Desktop Web
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (activeIndex < items.length - 1) {
          scrollToIndex(activeIndex + 1);
        } else if (hasMore && !loading) {
          onLoadMore?.();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (activeIndex > 0) {
          scrollToIndex(activeIndex - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, items.length, hasMore, loading, onLoadMore, scrollToIndex]);

  const handleVideoEnded = useCallback(() => {
    if (activeIndex < items.length - 1) {
      scrollToIndex(activeIndex + 1);
    } else if (hasMore && !loading && onLoadMore) {
      onLoadMore();
    }
  }, [activeIndex, items.length, hasMore, loading, onLoadMore, scrollToIndex]);

  if (items.length === 0 && loading) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-black gap-3">
        <Loader2 className="w-8 h-8 text-[#E5A00D] animate-spin" />
        <p className="text-xs text-zinc-400">正在加载 Plex 片库视频流...</p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-black px-8 text-center gap-3">
        <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center">
          <Film className="w-8 h-8 text-zinc-500" />
        </div>
        <h3 className="text-base font-bold text-white">{emptyTitle}</h3>
        <p className="text-xs text-zinc-400 max-w-xs leading-relaxed">{emptyDescription}</p>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="mt-2 px-5 py-2.5 rounded-full bg-[#E5A00D] text-black text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重新加载
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-black">
      <div
        ref={containerRef}
        className="h-full w-full overflow-y-scroll snap-y snap-mandatory no-scrollbar"
      >
        {items.map((item, idx) => {
          const distance = Math.abs(activeIndex - idx);
          const shouldRender = distance <= 1;

          // Douyin-style pre-buffering:
          // - Current slide: 'auto'
          // - Next slide (activeIndex + 1): upgrades to 'auto' as soon as current slide starts playing!
          // - Previous slide (activeIndex - 1): 'metadata'
          let preloadMode: 'auto' | 'metadata' | 'none' = 'none';
          if (idx === activeIndex) {
            preloadMode = 'auto';
          } else if (idx === activeIndex + 1) {
            preloadMode = activeSlideReady ? 'auto' : 'metadata';
          } else if (idx === activeIndex - 1) {
            preloadMode = 'metadata';
          }

          return (
            <div
              key={`${item.id}-${idx}`}
              data-slide-index={idx}
              className="h-full w-full snap-start snap-always relative shrink-0"
            >
              {shouldRender ? (
                <VideoSlide
                  item={item}
                  client={client}
                  contextItems={items}
                  isActive={activeIndex === idx}
                  preloadMode={preloadMode}
                  initialSeekSec={idx === initialIndex ? initialSeekSec : undefined}
                  onEnded={handleVideoEnded}
                  onPlayingStateChange={
                    activeIndex === idx ? setIsActivePlaying : undefined
                  }
                  onFirstReady={
                    activeIndex === idx ? () => setActiveSlideReady(true) : undefined
                  }
                  onRegisterBridge={
                    activeIndex === idx
                      ? (b) => {
                          activeBridgeRef.current = b;
                        }
                      : undefined
                  }
                  onJumpToContextIndex={(targetIdx) => scrollToIndex(targetIdx, true)}
                  bottomOffsetClass={bottomOffsetClass}
                />
              ) : (
                <div className="w-full h-full bg-black" />
              )}
            </div>
          );
        })}

        {loading && (
          <div className="h-24 w-full flex items-center justify-center bg-black">
            <Loader2 className="w-5 h-5 text-[#E5A00D] animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
};
