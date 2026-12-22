import React, { useRef, useState } from 'react';
import { formatSeconds } from '../utils/format';

interface ProgressScrubberProps {
  currentTime: number;
  duration: number;
  bufferedTime: number;
  onSeek: (targetSeconds: number) => void;
  onScrubStateChange?: (scrubbing: boolean) => void;
}

/**
 * Always-available interactive progress bar supporting BOTH touch drag (Android)
 * and mouse click/drag (Desktop Web) via Pointer Events + pointer capture.
 */
export const ProgressScrubber: React.FC<ProgressScrubberProps> = ({
  currentTime,
  duration,
  bufferedTime,
  onSeek,
  onScrubStateChange,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const [startTimeOnScrub, setStartTimeOnScrub] = useState(0);

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const displayTime = isScrubbing ? previewTime : currentTime;
  const progressPct = safeDuration > 0 ? Math.min(100, Math.max(0, (displayTime / safeDuration) * 100)) : 0;
  const bufferedPct = safeDuration > 0 ? Math.min(100, Math.max(0, (bufferedTime / safeDuration) * 100)) : 0;

  const calcTimeFromClientX = (clientX: number): number => {
    const track = trackRef.current;
    if (!track || safeDuration <= 0) return 0;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * safeDuration;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (safeDuration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = calcTimeFromClientX(e.clientX);
    setStartTimeOnScrub(currentTime);
    setPreviewTime(next);
    setIsScrubbing(true);
    onScrubStateChange?.(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!isScrubbing) return;
    const next = calcTimeFromClientX(e.clientX);
    setPreviewTime(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!isScrubbing) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    const finalTarget = calcTimeFromClientX(e.clientX);
    setIsScrubbing(false);
    onScrubStateChange?.(false);
    onSeek(finalTarget);
  };

  const deltaSec = Math.round(previewTime - startTimeOnScrub);

  return (
    <div
      className="relative w-full select-none touch-none"
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {/* Floating scrub time preview HUD above the thumb so fingers never obscure it */}
      {isScrubbing && safeDuration > 0 && (
        <div className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 flex flex-col items-center">
          <div className="px-4 py-1.5 rounded-full bg-black/80 backdrop-blur-xl border border-white/15 shadow-2xl flex items-center gap-2 whitespace-nowrap">
            <span className="text-base font-mono font-bold text-white">
              {formatSeconds(previewTime)}
            </span>
            <span className="text-xs font-mono text-zinc-400">/ {formatSeconds(safeDuration)}</span>
            {deltaSec !== 0 && (
              <span className="text-xs font-semibold text-[#E5A00D]">
                ({deltaSec > 0 ? `+${deltaSec}s` : `${deltaSec}s`})
              </span>
            )}
          </div>
        </div>
      )}

      {/* Time labels row */}
      <div className="flex items-center justify-between text-[11px] font-mono text-white/75 mb-1 px-0.5 pointer-events-none">
        <span>{formatSeconds(displayTime)}</span>
        <span>{safeDuration > 0 ? formatSeconds(safeDuration) : '--:--'}</span>
      </div>

      {/* Generous touch target (32px height) wrapping the sleek track */}
      <div
        ref={trackRef}
        role="slider"
        aria-label="播放进度"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(displayTime)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="group relative h-8 flex items-center cursor-pointer"
      >
        <div
          className={`relative w-full rounded-full bg-white/25 overflow-hidden transition-all duration-150 ${
            isScrubbing ? 'h-2' : 'h-1 group-hover:h-1.5'
          }`}
        >
          {/* Buffered bar */}
          <div
            className="absolute inset-y-0 left-0 bg-white/30 transition-all duration-200"
            style={{ width: `${bufferedPct}%` }}
          />
          {/* Played bar */}
          <div
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-amber-500 to-[#FBBF24]"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Thumb */}
        <div
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_rgba(229,160,13,0.9)] transition-transform duration-150 ${
            isScrubbing
              ? 'w-4 h-4 scale-110 ring-4 ring-[#E5A00D]/40'
              : 'w-2.5 h-2.5 scale-90 group-hover:scale-110'
          }`}
          style={{ left: `${progressPct}%` }}
        />
      </div>
    </div>
  );
};
