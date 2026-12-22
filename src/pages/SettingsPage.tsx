import React from 'react';
import {
  Check,
  CheckCircle2,
  EyeOff,
  HardDrive,
  Keyboard,
  LogOut,
  PlusCircle,
  RefreshCw,
  Server,
  Sliders,
  Trash2,
} from 'lucide-react';
import { SPEED_OPTIONS } from '../components/VideoSlide';
import { makeLibraryKey, useAppStore } from '../store/useAppStore';
import { PlaybackEngineMode, VideoFitMode } from '../types/plex';

export const SettingsPage: React.FC = () => {
  const {
    profiles,
    activeProfile,
    libraries,
    preferences,
    updatePreferences,
    toggleLibraryVisibility,
    setAllLibrariesVisibility,
    saveAndActivateProfile,
    switchProfile,
    deleteProfile,
    disconnectCurrent,
    loadServerData,
    showToast,
  } = useAppStore();

  const isCurrentProfileSaved = Boolean(
    activeProfile && profiles.some((p) => p.id === activeProfile.id)
  );

  const hiddenSet = new Set(preferences.hiddenLibraryKeys || []);
  const visibleCount = libraries.filter(
    (lib) => !hiddenSet.has(makeLibraryKey(activeProfile, lib.id))
  ).length;

  return (
    <div className="h-full w-full overflow-y-auto bg-[#09090B] text-white safe-top">
      <div className="max-w-2xl mx-auto px-4 py-5 pb-28 md:pb-10 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black">设置与服务器管理</h1>
              <span className="px-2 py-0.5 rounded-full bg-[#E5A00D]/15 border border-[#E5A00D]/30 text-[11px] font-mono font-bold text-[#E5A00D]">
                v0.1.0
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {isCurrentProfileSaved
                ? '当前服务器凭据已保存，下次打开自动登录'
                : '当前为临时登录模式，关闭或刷新页面后不会保留登录凭据'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              loadServerData();
              showToast('已重新同步片库与收藏');
            }}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            同步片库
          </button>
        </div>

        {/* Saved Servers Section */}
        <section className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
              <Server className="w-4 h-4 text-[#E5A00D]" />
              已保存的 Plex 服务器 ({profiles.length})
            </h2>
            <button
              type="button"
              onClick={disconnectCurrent}
              className="text-xs text-[#E5A00D] hover:underline flex items-center gap-1 font-semibold"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              添加/切换新服务器
            </button>
          </div>

          <div className="space-y-2">
            {activeProfile && !isCurrentProfileSaved && !activeProfile.isDemo && (
              <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {activeProfile.name}
                    <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                      临时会话 · 未保存
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                    {activeProfile.useProxy ? 'Docker 代理 (/plex-proxy)' : activeProfile.url}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await saveAndActivateProfile(activeProfile);
                    showToast('已保存当前服务器凭据');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#E5A00D] text-black text-xs font-bold shrink-0"
                >
                  保存凭据
                </button>
              </div>
            )}

            {profiles.length === 0 && isCurrentProfileSaved === false && (
              <div className="text-xs text-zinc-500 py-2">暂无已保存的服务器凭据</div>
            )}

            {profiles.map((p) => {
              const isCurrent = p.id === activeProfile?.id;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition ${
                    isCurrent
                      ? 'bg-[#E5A00D]/10 border-[#E5A00D]/40'
                      : 'bg-black/30 border-white/5 hover:bg-white/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => !isCurrent && switchProfile(p.id)}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <span className="truncate">{p.name}</span>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[#E5A00D] text-black font-bold shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          当前使用
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {p.useProxy ? 'Docker 代理 (/plex-proxy)' : p.url}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteProfile(p.id)}
                    title="移除该服务器"
                    className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Media Library Visibility Management (Placed right near top for fast selection!) */}
        <section className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-zinc-200 text-xs flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-[#E5A00D]" />
                展示的 Plex 视频片库 ({visibleCount} / {libraries.length})
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                点击勾选要展示的媒体库；取消勾选的媒体库将不会出现在「文件夹」「发现」和「搜索」页面
              </p>
            </div>

            {libraries.length > 0 && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setAllLibrariesVisibility(true)}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-zinc-200 transition"
                >
                  全选
                </button>
                <button
                  type="button"
                  onClick={() => setAllLibrariesVisibility(false)}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-zinc-400 transition"
                >
                  全不选
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {libraries.map((lib) => {
              const isVisible = !hiddenSet.has(makeLibraryKey(activeProfile, lib.id));
              return (
                <button
                  key={lib.id}
                  type="button"
                  onClick={() => toggleLibraryVisibility(lib.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 active:scale-95 ${
                    isVisible
                      ? 'bg-[#E5A00D]/15 border-[#E5A00D]/50 text-[#FBBF24] shadow-sm'
                      : 'bg-black/40 border-white/5 text-zinc-500 hover:text-zinc-300 hover:border-white/15'
                  }`}
                >
                  {isVisible ? (
                    <Check className="w-3.5 h-3.5 text-[#E5A00D] shrink-0" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  )}
                  <span>{lib.title}</span>
                  <span className={isVisible ? 'text-amber-300/60' : 'text-zinc-600'}>
                    ({lib.type})
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Playback Settings */}
        <section className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 space-y-4">
          <h2 className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-[#E5A00D]" />
            播放与解码设置
          </h2>

          {/* Engine Mode */}
          <div className="space-y-2">
            <div className="text-xs text-zinc-300 font-semibold">播放流策略</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'auto', label: '智能 (直连优先)' },
                  { id: 'direct', label: '仅原画直连' },
                  { id: 'hls', label: 'HLS 转码' },
                ] as Array<{ id: PlaybackEngineMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updatePreferences({ playbackMode: opt.id })}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                    preferences.playbackMode === opt.id
                      ? 'bg-[#E5A00D] text-black border-[#E5A00D]'
                      : 'bg-black/30 text-zinc-300 border-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500">
              “智能”会优先原画直连（零转码、极速拖动进度）；遇到 MKV/HEVC 等浏览器不兼容格式时自动回退 Plex HLS 转码。
            </p>
          </div>

          {/* Default Playback Speed up to 3.0x */}
          <div className="space-y-2">
            <div className="text-xs text-zinc-300 font-semibold">默认播放倍速（最高 3.0x）</div>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => updatePreferences({ playbackSpeed: spd })}
                  className={`py-2 rounded-xl text-xs font-mono font-bold border transition ${
                    preferences.playbackSpeed === spd
                      ? 'bg-[#E5A00D] text-black border-[#E5A00D]'
                      : 'bg-black/30 text-zinc-300 border-white/10'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          {/* Fit mode */}
          <div className="space-y-2">
            <div className="text-xs text-zinc-300 font-semibold">默认画面比例</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'smart', label: '智能适配' },
                  { id: 'contain', label: '完整无裁剪' },
                  { id: 'cover', label: '全屏铺满' },
                ] as Array<{ id: VideoFitMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updatePreferences({ fitMode: opt.id })}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    preferences.fitMode === opt.id
                      ? 'bg-[#E5A00D] text-black border-[#E5A00D]'
                      : 'bg-black/30 text-zinc-300 border-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Toggle switches */}
          <div className="divide-y divide-white/5">
            <label className="flex items-center justify-between py-3 cursor-pointer">
              <div>
                <div className="text-sm font-medium">自动淡出底部文字（防挡短剧字幕）</div>
                <div className="text-[11px] text-zinc-500">
                  播放 3.5 秒无操作后自动收起标题与按钮，仅留底边细进度线
                </div>
              </div>
              <input
                type="checkbox"
                checked={preferences.autoHideControls}
                onChange={(e) => updatePreferences({ autoHideControls: e.target.checked })}
                className="w-5 h-5 accent-[#E5A00D]"
              />
            </label>

            <label className="flex items-center justify-between py-3 cursor-pointer">
              <div>
                <div className="text-sm font-medium">文件夹与搜索「按剧聚合」</div>
                <div className="text-[11px] text-zinc-500">
                  自动将 文件名.S01.E01 等多集文件合并为单张短剧封面卡
                </div>
              </div>
              <input
                type="checkbox"
                checked={preferences.groupSeriesInFolders}
                onChange={(e) =>
                  updatePreferences({ groupSeriesInFolders: e.target.checked })
                }
                className="w-5 h-5 accent-[#E5A00D]"
              />
            </label>

            <label className="flex items-center justify-between py-3 cursor-pointer">
              <div>
                <div className="text-sm font-medium">播完自动连播下一个</div>
                <div className="text-[11px] text-zinc-500">关闭则单曲循环当前视频</div>
              </div>
              <input
                type="checkbox"
                checked={preferences.autoPlayNext}
                onChange={(e) => updatePreferences({ autoPlayNext: e.target.checked })}
                className="w-5 h-5 accent-[#E5A00D]"
              />
            </label>

            <label className="flex items-center justify-between py-3 cursor-pointer">
              <div>
                <div className="text-sm font-medium">断点续播 (Plex ViewOffset)</div>
                <div className="text-[11px] text-zinc-500">从 Plex 记录的上次观看进度继续播放</div>
              </div>
              <input
                type="checkbox"
                checked={preferences.resumeFromPlexOffset}
                onChange={(e) => updatePreferences({ resumeFromPlexOffset: e.target.checked })}
                className="w-5 h-5 accent-[#E5A00D]"
              />
            </label>

            <label className="flex items-center justify-between py-3 cursor-pointer">
              <div>
                <div className="text-sm font-medium">同步播放进度回 Plex</div>
                <div className="text-[11px] text-zinc-500">让“未看优先”推荐更准确</div>
              </div>
              <input
                type="checkbox"
                checked={preferences.syncTimelineToPlex}
                onChange={(e) => updatePreferences({ syncTimelineToPlex: e.target.checked })}
                className="w-5 h-5 accent-[#E5A00D]"
              />
            </label>
          </div>
        </section>

        {/* Shortcuts */}
        <section className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 space-y-2 text-xs text-zinc-400">
          <div className="font-bold text-zinc-300 flex items-center gap-1.5">
            <Keyboard className="w-4 h-4 text-[#E5A00D]" />
            手势与快捷键说明
          </div>
          <ul className="space-y-1 text-[11px] leading-relaxed list-disc list-inside text-zinc-400">
            <li>调进度：支持底部进度条拖拽，或直接在画面任意位置「左右横滑」快进/快退（自动清屏预览）</li>
            <li>防挡字幕：播放自动淡出文字，也可点控制栏「眼睛图标 / C 键」一键纯清屏</li>
            <li>短剧追剧：自动识别 “文件名.S01.E01”，推荐流支持一键看全集，「在追」页自动记忆集数与秒数</li>
            <li>触控手势：单击暂停/播放 · 双击中央收藏 · 双击左右两侧 ±10 秒 · 长按 3.0x 倍速</li>
            <li>键盘与耳机：↑/↓ 或蓝牙耳机切集 · ←/→ ±5 秒 · 空格 暂停 · F 全屏 · C 清屏 · M 静音</li>
          </ul>
        </section>

        {/* Return to Login without deleting credentials */}
        <button
          type="button"
          onClick={disconnectCurrent}
          className="w-full py-3.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 text-xs font-bold flex items-center justify-center gap-2 transition"
        >
          <LogOut className="w-4 h-4" />
          退出当前登录
        </button>
      </div>
    </div>
  );
};
