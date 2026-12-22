import React, { useEffect, useState } from 'react';
import { ArrowLeft, ListOrdered, Shuffle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { shuffleArray } from '../utils/format';
import { VerticalFeed } from './VerticalFeed';

export const PlaylistPlayerOverlay: React.FC = () => {
  const {
    client,
    playlistSession,
    isFullscreen,
    isPureMode,
    closePlaylist,
    openPlaylist,
    showToast,
  } = useAppStore();
  const [currentIndex, setCurrentIndex] = useState(playlistSession?.startIndex || 0);
  const [queueKey, setQueueKey] = useState(0);

  useEffect(() => {
    if (playlistSession) {
      setCurrentIndex(playlistSession.startIndex);
      setQueueKey((k) => k + 1);
    }
  }, [playlistSession]);

  if (!client || !playlistSession) return null;

  const handleShuffleQueue = () => {
    const shuffled = shuffleArray(playlistSession.items);
    openPlaylist({
      ...playlistSession,
      subtitle: `已打乱顺序 · 共 ${shuffled.length} 个`,
      items: shuffled,
      startIndex: 0,
    });
    showToast('已打乱当前播放队列');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      {/* Top Overlay Header (hidden in immersive fullscreen or pure clear-screen mode) */}
      {!isFullscreen && !isPureMode && (
        <div className="absolute top-0 inset-x-0 z-40 safe-top bg-gradient-to-b from-black/85 via-black/45 to-transparent pointer-events-none">
          <div className="flex items-center justify-between gap-2 px-3 h-14 pointer-events-auto">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={closePlaylist}
                className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md border border-white/10 flex items-center justify-center text-white shrink-0 active:scale-90 transition"
                title="返回"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate drop-shadow">
                  {playlistSession.title}
                </div>
                <div className="text-[10px] text-zinc-300 flex items-center gap-1.5">
                  <ListOrdered className="w-3 h-3 text-[#E5A00D]" />
                  <span>
                    {currentIndex + 1} / {playlistSession.items.length}
                  </span>
                  {playlistSession.subtitle && <span>· {playlistSession.subtitle}</span>}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleShuffleQueue}
              title="随机打乱队列"
              className="px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 hover:bg-white/15 transition"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#E5A00D]" />
              打乱
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen Vertical Player */}
      <VerticalFeed
        key={queueKey}
        items={playlistSession.items}
        client={client}
        initialIndex={playlistSession.startIndex}
        initialSeekSec={playlistSession.initialSeekSec}
        onActiveIndexChange={(idx) => setCurrentIndex(idx)}
        bottomOffsetClass="pb-4 safe-bottom"
      />
    </div>
  );
};
