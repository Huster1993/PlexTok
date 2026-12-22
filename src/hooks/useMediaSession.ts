import { useEffect } from 'react';
import { PlexVideoItem } from '../types/plex';
import { parseEpisodeInfo } from '../utils/episodeParser';

interface UseMediaSessionOptions {
  item: PlexVideoItem | null;
  posterUrl?: string;
  isPlaying: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  onSeekBy?: (deltaSec: number) => void;
  onSeekTo?: (targetSec: number) => void;
}

/**
 * Integrates with OS MediaSession API for lock-screen metadata, Bluetooth headphone
 * previous/next episode buttons, and hardware media keys.
 */
export function useMediaSession({
  item,
  posterUrl,
  isPlaying,
  onPlay,
  onPause,
  onPrevTrack,
  onNextTrack,
  onSeekBy,
  onSeekTo,
}: UseMediaSessionOptions) {
  useEffect(() => {
    if (!('mediaSession' in navigator) || !item) return;

    const ep = parseEpisodeInfo(item);
    const title = ep ? `${ep.seriesTitle} · ${ep.fullCode}` : item.title;
    const artist = ep?.seriesTitle || item.sectionTitle || 'PlexTok';

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist,
        album: item.sectionTitle || 'PlexTok',
        artwork: posterUrl
          ? [{ src: posterUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
    } catch {
      // ignore invalid artwork MIME errors
    }
  }, [item, posterUrl]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // unsupported action on this browser
      }
    };

    safeSet('play', onPlay ? () => onPlay() : null);
    safeSet('pause', onPause ? () => onPause() : null);
    safeSet('previoustrack', onPrevTrack ? () => onPrevTrack() : null);
    safeSet('nexttrack', onNextTrack ? () => onNextTrack() : null);
    safeSet('seekbackward', onSeekBy ? (d) => onSeekBy(-(d.seekOffset || 10)) : null);
    safeSet('seekforward', onSeekBy ? (d) => onSeekBy(d.seekOffset || 10) : null);
    safeSet(
      'seekto',
      onSeekTo
        ? (d) => {
            if (typeof d.seekTime === 'number') onSeekTo(d.seekTime);
          }
        : null
    );

    return () => {
      safeSet('play', null);
      safeSet('pause', null);
      safeSet('previoustrack', null);
      safeSet('nexttrack', null);
      safeSet('seekbackward', null);
      safeSet('seekforward', null);
      safeSet('seekto', null);
    };
  }, [onPlay, onPause, onPrevTrack, onNextTrack, onSeekBy, onSeekTo]);
}
