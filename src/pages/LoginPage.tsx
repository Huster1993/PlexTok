import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  Play,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { PLEX_OAUTH_CALLBACK_URL, PlexClient } from '../services/plexClient';
import { DEMO_PROFILE } from '../services/demoClient';
import { useAppStore } from '../store/useAppStore';
import { PlexDiscoveredServer, PlexPinSession, PlexServerProfile } from '../types/plex';
import { normalizeServerUrl } from '../utils/format';

type LoginTab = 'manual' | 'oauth';

export const LoginPage: React.FC = () => {
  const { profiles, loginWithProfile, switchProfile, deleteProfile, showToast } =
    useAppStore();

  const runtimeProxyAvailable = Boolean(window.__PLEXTOK_CONFIG__?.proxyEnabled);

  const [tab, setTab] = useState<LoginTab>('manual');
  const [serverName, setServerName] = useState('');
  const [serverUrl, setServerUrl] = useState(window.__PLEXTOK_CONFIG__?.defaultServerUrl || '');
  const [token, setToken] = useState(window.__PLEXTOK_CONFIG__?.defaultToken || '');
  const [useProxy, setUseProxy] = useState(runtimeProxyAvailable);
  const [rememberCredentials, setRememberCredentials] = useState(false);
  const [loading, setLoading] = useState(false);
  const [manualCheckingPin, setManualCheckingPin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Plex OAuth PIN state
  const [pinSession, setPinSession] = useState<PlexPinSession | null>(null);
  const [polling, setPolling] = useState(false);
  const [discoveredServers, setDiscoveredServers] = useState<PlexDiscoveredServer[]>([]);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pinSessionRef = useRef<PlexPinSession | null>(null);
  const handledPinIdRef = useRef<number | null>(null);
  const checkingPinRef = useRef(false);

  const stopPollingTimer = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const openAuthBrowser = useCallback(async (url: string) => {
    if (Capacitor.isNativePlatform()) {
      await Browser.open({
        url,
        toolbarColor: '#09090B',
        presentationStyle: 'popover',
      });
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, []);

  const closeAuthBrowser = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await Browser.close();
    } catch {
      // Ignore if Custom Tab was already closed by deep-link or user
    }
    setTimeout(() => {
      try {
        window.PlexTokNative?.bringToFront();
      } catch {
        // Ignore
      }
    }, 120);
  }, []);

  const checkPinOnce = useCallback(
    async (manualTrigger = false) => {
      const pin = pinSessionRef.current;
      if (!pin || handledPinIdRef.current === pin.id || checkingPinRef.current) {
        return;
      }

      checkingPinRef.current = true;
      if (manualTrigger) {
        setManualCheckingPin(true);
        setError(null);
      }

      try {
        const authToken = await PlexClient.pollAuthPin(pin.id, pin.clientIdentifier);
        if (!authToken) {
          if (manualTrigger) {
            showToast('尚未检测到授权完成，请在 Plex 页面点击登录/授权');
          }
          return;
        }

        // Prevent duplicate completion from concurrent timer / deep-link / resume callbacks
        handledPinIdRef.current = pin.id;
        pinSessionRef.current = null;
        stopPollingTimer();
        setPolling(false);
        setPinSession(null);

        await closeAuthBrowser();
        showToast('Plex 账号授权成功，正在获取服务器列表...');

        setLoading(true);
        try {
          const servers = await PlexClient.discoverServers(authToken);
          if (servers.length === 0) {
            setError('授权成功，但未在账号下找到可用 Plex 服务器');
          } else {
            setDiscoveredServers(servers);
          }
        } catch (srvErr: any) {
          setError(srvErr?.message || '授权成功，但获取 Plex 服务器列表失败');
        } finally {
          setLoading(false);
        }
      } catch {
        if (manualTrigger) {
          setError('检测授权状态失败，请检查网络连接后重试');
        }
      } finally {
        checkingPinRef.current = false;
        if (manualTrigger) {
          setManualCheckingPin(false);
        }
      }
    },
    [closeAuthBrowser, showToast, stopPollingTimer]
  );

  // Listen for deep-link callback (plextok://auth-callback), Custom Tab close, and app foreground resume
  useEffect(() => {
    const handles: Array<{ remove: () => Promise<void> }> = [];

    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('appUrlOpen', ({ url }) => {
        if (url && url.startsWith(PLEX_OAUTH_CALLBACK_URL)) {
          Browser.close().catch(() => {});
          checkPinOnce(false);
        }
      }).then((h) => handles.push(h));

      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && pinSessionRef.current) {
          checkPinOnce(false);
        }
      }).then((h) => handles.push(h));

      Browser.addListener('browserFinished', () => {
        if (pinSessionRef.current) {
          checkPinOnce(false);
        }
      }).then((h) => handles.push(h));
    }

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && pinSessionRef.current) {
        checkPinOnce(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      stopPollingTimer();
      handles.forEach((h) => h.remove().catch(() => {}));
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [checkPinOnce, stopPollingTimer]);

  const cancelPlexOAuth = async () => {
    stopPollingTimer();
    pinSessionRef.current = null;
    setPinSession(null);
    setPolling(false);
    setError(null);
    if (Capacitor.isNativePlatform()) {
      Browser.close().catch(() => {});
    }
  };

  const handleManualConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const cleanUrl = useProxy ? window.location.origin : normalizeServerUrl(serverUrl);
      const info = await PlexClient.testConnection(cleanUrl, token.trim(), useProxy);
      const profile: PlexServerProfile = {
        id: `${info.machineIdentifier}-${useProxy ? 'proxy' : cleanUrl}`,
        name: serverName.trim() || info.friendlyName || 'Plex Server',
        url: cleanUrl,
        token: token.trim(),
        machineIdentifier: info.machineIdentifier,
        username: info.friendlyName || 'Plex User',
        useProxy,
        lastUsedAt: Date.now(),
      };
      await loginWithProfile(profile, rememberCredentials);
      showToast(
        rememberCredentials
          ? `已连接并保存 ${profile.name}`
          : `已临时登录 ${profile.name}（关闭后不保留凭据）`
      );
    } catch (err: any) {
      setError(err?.message || '连接 Plex 服务器失败');
    } finally {
      setLoading(false);
    }
  };

  const startPlexOAuth = async () => {
    setError(null);
    setDiscoveredServers([]);
    setLoading(true);
    try {
      const pin = await PlexClient.createAuthPin();
      handledPinIdRef.current = null;
      pinSessionRef.current = pin;
      setPinSession(pin);
      setPolling(true);

      await openAuthBrowser(pin.authUrl);

      stopPollingTimer();
      let attempts = 0;
      pollTimerRef.current = setInterval(() => {
        attempts += 1;
        if (attempts > 120) {
          stopPollingTimer();
          pinSessionRef.current = null;
          setPolling(false);
          setPinSession(null);
          setError('授权超时，请重新点击获取授权码');
          return;
        }
        checkPinOnce(false);
      }, 1500);
    } catch (err: any) {
      setError(err?.message || '无法连接 plex.tv 进行授权，请尝试手动 Token 连接');
    } finally {
      setLoading(false);
    }
  };

  const connectDiscoveredConnection = async (server: PlexDiscoveredServer, uri: string) => {
    setLoading(true);
    setError(null);
    try {
      const info = await PlexClient.testConnection(uri, server.accessToken, false);
      const profile: PlexServerProfile = {
        id: `${server.clientIdentifier}-${uri}`,
        name: server.name || info.friendlyName,
        url: normalizeServerUrl(uri),
        token: server.accessToken,
        machineIdentifier: server.clientIdentifier || info.machineIdentifier,
        username: server.name,
        useProxy: false,
        lastUsedAt: Date.now(),
      };
      await loginWithProfile(profile, rememberCredentials);
      showToast(
        rememberCredentials
          ? `已连接并保存 ${profile.name}`
          : `已临时登录 ${profile.name}（关闭后不保留凭据）`
      );
    } catch (err: any) {
      setError(`地址 ${uri} 不可达：${err?.message || '请尝试该服务器的其他连接地址'}`);
    } finally {
      setLoading(false);
    }
  };

  const enterDemoMode = async () => {
    await loginWithProfile(DEMO_PROFILE, false);
    showToast('已进入演示模式');
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#09090B] text-white overflow-y-auto safe-top safe-bottom">
      <div className="relative min-h-[100dvh] flex flex-col items-center justify-center px-4 py-8">
        {/* Ambient Plex Gold glow */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-[320px] rounded-full bg-[#E5A00D]/15 blur-[120px]" />
          <div className="absolute bottom-0 right-0 w-[320px] h-[320px] rounded-full bg-amber-600/10 blur-[120px]" />
        </div>

        <div className="relative z-10 w-full max-w-md space-y-6">
          {/* Brand Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] shadow-lg shadow-amber-500/20 mb-1">
              <Play className="w-8 h-8 text-black fill-black ml-0.5" />
            </div>
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-3xl font-black tracking-tight">
                Plex<span className="text-[#E5A00D]">Tok</span>
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-zinc-400">
                v0.1.0
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              专为 Plex 打造的竖屏流 · 文件夹播放 · 精准进度控制
            </p>
          </div>

          {/* Saved Servers List */}
          {profiles.length > 0 && (
            <div className="bg-zinc-900/80 backdrop-blur-xl border border-white/10 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-zinc-400 font-semibold px-1">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#E5A00D]" />
                  已保存的服务器
                </span>
                <span>{profiles.length} 个</span>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto no-scrollbar">
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className="group flex items-center justify-between gap-2 p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 transition"
                  >
                    <button
                      type="button"
                      onClick={() => switchProfile(p.id)}
                      className="flex-1 flex items-center gap-3 text-left min-w-0"
                    >
                      <div className="w-9 h-9 rounded-lg bg-[#E5A00D]/15 text-[#E5A00D] flex items-center justify-center shrink-0">
                        <Server className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                          {p.name}
                          {p.useProxy && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-medium">
                              代理
                            </span>
                          )}
                          {p.isDemo && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-medium">
                              演示
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {p.useProxy ? 'Docker 内置反向代理' : p.url}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteProfile(p.id)}
                      title="删除保存的服务器"
                      className="p-2 text-zinc-500 hover:text-red-400 rounded-lg transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Add / Connect New Server Card */}
          <div className="bg-zinc-900/80 backdrop-blur-xl border border-white/10 rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-black/50 rounded-xl border border-white/5">
              <button
                type="button"
                onClick={() => {
                  setTab('manual');
                  setError(null);
                }}
                className={`py-2.5 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 ${
                  tab === 'manual'
                    ? 'bg-[#E5A00D] text-black shadow'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                服务器直连 / Token
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('oauth');
                  setError(null);
                }}
                className={`py-2.5 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 ${
                  tab === 'oauth'
                    ? 'bg-[#E5A00D] text-black shadow'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Plex 账号授权
              </button>
            </div>

            {tab === 'manual' ? (
              <form onSubmit={handleManualConnect} className="space-y-3.5">
                {runtimeProxyAvailable && (
                  <label className="flex items-center justify-between p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-emerald-300">
                        使用 Docker 内置反向代理 (/plex-proxy)
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        自动转发至环境变量配置的 Plex 地址，彻底避免浏览器跨域
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={useProxy}
                      onChange={(e) => setUseProxy(e.target.checked)}
                      className="w-4 h-4 accent-[#E5A00D]"
                    />
                  </label>
                )}

                {!useProxy && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-zinc-400">
                      Plex 服务器地址
                    </label>
                    <input
                      type="text"
                      required
                      value={serverUrl}
                      onChange={(e) => setServerUrl(e.target.value)}
                      placeholder="例如: http://192.168.1.10:32400"
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-3.5 py-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E5A00D]"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-zinc-400">
                    X-Plex-Token
                  </label>
                  <input
                    type="password"
                    required
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="输入你的 Plex Token"
                    className="w-full bg-black/50 border border-white/10 rounded-xl px-3.5 py-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E5A00D]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-zinc-400">
                    备注名称（可选）
                  </label>
                  <input
                    type="text"
                    value={serverName}
                    onChange={(e) => setServerName(e.target.value)}
                    placeholder="例如: 家里 NAS / 远程 Plex"
                    className="w-full bg-black/50 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E5A00D]"
                  />
                </div>

                <label className="flex items-center gap-2.5 px-1 py-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberCredentials}
                    onChange={(e) => setRememberCredentials(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#E5A00D]"
                  />
                  <span className="text-xs text-zinc-300">
                    保存服务器地址与 Token（下次打开自动登录）
                  </span>
                </label>

                {error && (
                  <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3 leading-relaxed">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-xl bg-[#E5A00D] hover:bg-amber-400 active:scale-[0.99] text-black font-bold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  连接并登录
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  通过 Plex 官方 PIN 授权登录，无需手动查找 Token；登录成功后将自动关闭授权页并返回 PlexTok 展示你的内网/外网服务器。
                </p>

                <label className="flex items-center gap-2.5 px-1 py-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberCredentials}
                    onChange={(e) => setRememberCredentials(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#E5A00D]"
                  />
                  <span className="text-xs text-zinc-300">
                    保存账号授权与服务器信息（下次打开自动登录）
                  </span>
                </label>

                {!pinSession && discoveredServers.length === 0 && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={startPlexOAuth}
                    className="w-full py-3.5 rounded-xl bg-[#E5A00D] hover:bg-amber-400 text-black font-bold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ExternalLink className="w-4 h-4" />
                    )}
                    前往 Plex 官方页面授权
                  </button>
                )}

                {pinSession && polling && (
                  <div className="p-4 rounded-2xl bg-black/50 border border-[#E5A00D]/30 text-center space-y-3">
                    <div className="text-xs text-zinc-400">正在等待 Plex 页面完成授权...</div>
                    <div className="text-2xl font-mono font-black tracking-[0.25em] text-[#E5A00D]">
                      {pinSession.code}
                    </div>
                    <button
                      type="button"
                      onClick={() => openAuthBrowser(pinSession.authUrl)}
                      className="inline-flex items-center gap-1.5 text-xs text-amber-300 hover:underline"
                    >
                      重新打开 Plex 授权页面
                      <ExternalLink className="w-3 h-3" />
                    </button>
                    <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5A00D]" />
                      授权完成后将自动跳回应用（也可随时点击左上角关闭返回）
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={manualCheckingPin}
                        onClick={() => checkPinOnce(true)}
                        className="py-2.5 px-3 rounded-xl bg-[#E5A00D] hover:bg-amber-400 text-black font-bold text-xs transition flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        {manualCheckingPin ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        我已登录，立即检测
                      </button>
                      <button
                        type="button"
                        onClick={cancelPlexOAuth}
                        className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-200 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                      >
                        <X className="w-3.5 h-3.5" />
                        取消 / 重新获取
                      </button>
                    </div>
                  </div>
                )}

                {discoveredServers.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        授权成功，请选择要连接的服务器线路：
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDiscoveredServers([]);
                          setError(null);
                        }}
                        className="text-[11px] text-zinc-400 hover:text-white"
                      >
                        重新授权
                      </button>
                    </div>
                    <div className="space-y-2 max-h-60 overflow-y-auto no-scrollbar">
                      {discoveredServers.map((srv) => (
                        <div
                          key={srv.clientIdentifier}
                          className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-2"
                        >
                          <div className="text-sm font-bold text-white">{srv.name}</div>
                          <div className="space-y-1.5">
                            {srv.connections.map((conn) => (
                              <button
                                key={conn.uri}
                                type="button"
                                disabled={loading}
                                onClick={() => connectDiscoveredConnection(srv, conn.uri)}
                                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/5 hover:bg-[#E5A00D]/20 text-left text-xs transition"
                              >
                                <span className="truncate text-zinc-200 flex items-center gap-1.5">
                                  <Wifi className="w-3.5 h-3.5 text-[#E5A00D] shrink-0" />
                                  {conn.uri}
                                </span>
                                <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-300">
                                  {conn.local ? '内网' : conn.relay ? '中继' : '远程'}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {error && (
                  <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
                    {error}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Demo mode shortcut */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={enterDemoMode}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#E5A00D]" />
              暂不连接服务器，先体验演示模式
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
