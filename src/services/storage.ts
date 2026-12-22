import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

const STORAGE_PREFIX = 'plextok_v1_';

/**
 * Dual-layer persistent storage:
 * - On Android/iOS native Capacitor builds: persists to native SharedPreferences (@capacitor/preferences)
 *   AND mirrors to localStorage for instant synchronous access.
 * - On Web/Docker: persists to localStorage.
 */
export const persistentStorage = {
  async getItem<T>(key: string): Promise<T | null> {
    const fullKey = `${STORAGE_PREFIX}${key}`;

    if (Capacitor.isNativePlatform()) {
      try {
        const { value } = await Preferences.get({ key: fullKey });
        if (value !== null) {
          // Keep localStorage mirror fresh
          try {
            localStorage.setItem(fullKey, value);
          } catch {
            // ignore quota errors
          }
          return JSON.parse(value) as T;
        }
      } catch (err) {
        console.warn('[Storage] Capacitor Preferences.get failed, falling back to localStorage', err);
      }
    }

    try {
      const raw = localStorage.getItem(fullKey);
      if (raw !== null) {
        return JSON.parse(raw) as T;
      }
    } catch (err) {
      console.warn('[Storage] localStorage.getItem failed', err);
    }
    return null;
  },

  async setItem<T>(key: string, data: T): Promise<void> {
    const fullKey = `${STORAGE_PREFIX}${key}`;
    const serialized = JSON.stringify(data);

    try {
      localStorage.setItem(fullKey, serialized);
    } catch (err) {
      console.warn('[Storage] localStorage.setItem failed', err);
    }

    if (Capacitor.isNativePlatform()) {
      try {
        await Preferences.set({ key: fullKey, value: serialized });
      } catch (err) {
        console.warn('[Storage] Capacitor Preferences.set failed', err);
      }
    }
  },

  async removeItem(key: string): Promise<void> {
    const fullKey = `${STORAGE_PREFIX}${key}`;
    try {
      localStorage.removeItem(fullKey);
    } catch {
      // ignore
    }
    if (Capacitor.isNativePlatform()) {
      try {
        await Preferences.remove({ key: fullKey });
      } catch {
        // ignore
      }
    }
  },

  getOrCreateClientId(): string {
    const key = `${STORAGE_PREFIX}client_identifier`;
    try {
      const existing = localStorage.getItem(key);
      if (existing) return existing;
    } catch {
      // ignore
    }
    const generated = `plextok-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      localStorage.setItem(key, generated);
    } catch {
      // ignore
    }
    if (Capacitor.isNativePlatform()) {
      Preferences.set({ key, value: generated }).catch(() => {});
    }
    return generated;
  },
};
