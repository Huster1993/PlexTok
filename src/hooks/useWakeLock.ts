import { useEffect, useRef } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

/**
 * Keeps mobile/tablet screen awake while video is actively playing.
 * Automatically releases when paused or backgrounded, and re-acquires on foreground resume.
 */
export function useWakeLock(isActivePlaying: boolean) {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<WakeLockSentinelLike>;
      };
    };

    if (!nav.wakeLock) return;

    let cancelled = false;

    const acquire = async () => {
      if (!isActivePlaying || document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      try {
        const sentinel = await nav.wakeLock!.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
        } else {
          sentinelRef.current = sentinel;
        }
      } catch {
        // Ignore if battery saver or browser policy denies wake lock
      }
    };

    const release = async () => {
      if (sentinelRef.current && !sentinelRef.current.released) {
        try {
          await sentinelRef.current.release();
        } catch {
          // ignore
        }
      }
      sentinelRef.current = null;
    };

    if (isActivePlaying) {
      acquire();
    } else {
      release();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isActivePlaying) {
        acquire();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      release();
    };
  }, [isActivePlaying]);
}
