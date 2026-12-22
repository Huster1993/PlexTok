import React, { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Compass, FolderOpen, History, Loader2, Play, Search, Settings } from 'lucide-react';
import { PlaylistPlayerOverlay } from './components/PlaylistPlayerOverlay';
import { DiscoverPage } from './pages/DiscoverPage';
import { FoldersPage } from './pages/FoldersPage';
import { HistoryPage } from './pages/HistoryPage';
import { LoginPage } from './pages/LoginPage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { MainTab, useAppStore } from './store/useAppStore';

const NAV_ITEMS: Array<{ id: MainTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'discover', label: '发现', icon: Compass },
  { id: 'folders', label: '文件夹', icon: FolderOpen },
  { id: 'history', label: '在追', icon: History },
  { id: 'search', label: '搜索', icon: Search },
  { id: 'settings', label: '设置', icon: Settings },
];

export default function App() {
  const {
    hydrated,
    activeProfile,
    activeTab,
    setActiveTab,
    playlistSession,
    closePlaylist,
    isFullscreen,
    setFullscreen,
    toggleFullscreen,
    toastMessage,
    showToast,
    hydrate,
  } = useAppStore();

  const lastBackPressRef = useRef(0);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Keep store isFullscreen synced when user presses Esc to exit DOM Fullscreen
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const domFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      if (!domFs && useAppStore.getState().isFullscreen) {
        setFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [setFullscreen]);

  // Android hardware back button support via @capacitor/app
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let listenerHandle: { remove: () => Promise<void> } | null = null;

    CapApp.addListener('backButton', () => {
      const state = useAppStore.getState();
      if (state.isFullscreen) {
        state.toggleFullscreen();
        return;
      }
      if (state.playlistSession) {
        state.closePlaylist();
        return;
      }
      if (state.activeTab !== 'discover') {
        state.setActiveTab('discover');
        return;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        CapApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        state.showToast('再按一次返回键退出 PlexTok');
      }
    }).then((h) => {
      listenerHandle = h;
    });

    return () => {
      listenerHandle?.remove();
    };
  }, [closePlaylist, setActiveTab, showToast, toggleFullscreen]);

  // Wait for storage hydration so LoginPage never flashes on auto-login
  if (!hydrated) {
    return (
      <div className="h-[100dvh] w-full bg-[#09090B] flex flex-col items-center justify-center gap-3 text-white">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] flex items-center justify-center shadow-lg shadow-amber-500/20">
          <Play className="w-7 h-7 text-black fill-black ml-0.5" />
        </div>
        <Loader2 className="w-5 h-5 text-[#E5A00D] animate-spin" />
      </div>
    );
  }

  if (!activeProfile) {
    return (
      <>
        <LoginPage />
        {toastMessage && (
          <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full bg-zinc-900/95 border border-white/15 text-xs font-semibold text-white shadow-2xl">
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="h-[100dvh] w-full bg-[#09090B] text-white flex flex-col md:flex-row overflow-hidden">
      {/* Desktop Left Navigation Rail (hidden in fullscreen) */}
      {!isFullscreen && (
        <aside className="hidden md:flex md:flex-col md:w-20 lg:w-52 shrink-0 bg-[#0D0D11] border-r border-white/10 py-5 px-3 justify-between z-40">
          <div className="space-y-6">
            <div className="flex items-center gap-2.5 px-2">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] flex items-center justify-center shrink-0">
                <Play className="w-5 h-5 text-black fill-black ml-0.5" />
              </div>
              <span className="hidden lg:inline text-lg font-black tracking-tight">
                Plex<span className="text-[#E5A00D]">Tok</span>
              </span>
            </div>

            <nav className="space-y-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center justify-center lg:justify-start gap-3 px-3 py-3 rounded-xl text-sm font-bold transition ${
                      active
                        ? 'bg-[#E5A00D] text-black shadow-lg shadow-amber-500/20'
                        : 'text-zinc-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="hidden lg:inline">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden lg:block px-2 py-2.5 rounded-xl bg-white/[0.03] border border-white/5">
            <div className="text-[10px] text-zinc-500 uppercase font-semibold">当前服务器</div>
            <div className="text-xs font-bold text-zinc-200 truncate mt-0.5">
              {activeProfile.name}
            </div>
          </div>
        </aside>
      )}

      {/* Main Active Viewport */}
      <main className="relative flex-1 h-full overflow-hidden">
        {activeTab === 'discover' && <DiscoverPage />}
        {activeTab === 'folders' && <FoldersPage />}
        {activeTab === 'history' && <HistoryPage />}
        {activeTab === 'search' && <SearchPage />}
        {activeTab === 'settings' && <SettingsPage />}
      </main>

      {/* Mobile Bottom Navigation Bar (hidden in fullscreen) */}
      {!isFullscreen && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#09090B]/90 backdrop-blur-xl border-t border-white/10 safe-bottom">
          <div className="grid grid-cols-5 h-16">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 transition ${
                    active ? 'text-[#E5A00D]' : 'text-zinc-400'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'scale-110' : ''} transition-transform`} />
                  <span className="text-[10px] font-bold">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Fullscreen Folder / Search Playlist Overlay */}
      {playlistSession && <PlaylistPlayerOverlay />}

      {/* Global Toast */}
      {toastMessage && (
        <div className="pointer-events-none fixed top-16 md:top-6 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full bg-zinc-900/95 backdrop-blur-xl border border-white/15 text-xs font-semibold text-white shadow-2xl whitespace-nowrap">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
