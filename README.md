# PlexTok

专为 **Plex Media Server** 全新架构开发的沉浸式竖屏短视频、短剧与多级文件夹视频播放器，同时支持 **Docker / NAS 自建 Web** 与 **Android 原生安装包 (Capacitor 6 APK)**。

> **致谢与参考说明（Acknowledgements）**  
> 本项目的产品形态与 Plex 接口交互思路参考了开源项目 **[EmbyTok](https://github.com/migumigu/EmbyTok)**。在此基础上，**PlexTok** 移除了 Emby 相关耦合，针对 **Plex Media Server** 从零采用 `React 18 + TypeScript + Tailwind CSS + Zustand + hls.js + Capacitor 6` 重新设计与开发，重点补齐了原生多级文件夹浏览与递归播放、全视频丝滑进度控制、短剧追剧/聚合选集、媒体库按需隐藏以及 Android 原生 OAuth 授权自动回跳等核心体验。特此向 EmbyTok 作者致谢！

---

## 核心特性

### 1. 抖音 / 红果短剧级沉浸刷片与追剧体验
- **多片库加权智能推荐引擎**：并行拉取所有可见片库并加权混排（未看优先 + 最近入库 + 长尾随机），内置会话去重与同系列防连播，支持 **推荐 / 未看 / 最新 / 随机 / 收藏** 5 种流模式及横竖屏、时长筛选。
- **短剧自动识别与一键看全集**：自动解析原生 Plex 剧集及个人媒体命名（如 `剧名.S01.E01.mp4`、`第01集`、`EP01`）。推荐流刷到单集时底部自动浮现 **「看全集 · 从第 1 集连播 / 续播 SxxExx」** 快捷横幅与底部选集抽屉。
- **「在追」观看历史**：独立「在追」标签页，按剧/单集自动记忆上次观看到的具体集数（`SxxExx`）与秒数，随时一键无缝续播。
- **防挡字幕自动淡出 & 一键纯清屏**：播放 3.5 秒无操作后自动淡出底部标题与控制栏（仅留底边 2px 极细进度线），也可点击眼睛图标（或键盘 `C` 键）开启零遮挡**纯清屏模式**。
- **原生级播放保障**：支持下一集 `preload="auto"` 首帧预缓冲、播放期间屏幕常亮防息屏（Screen Wake Lock API）、系统锁屏卡片及蓝牙耳机上下集切换（MediaSession API）。

### 2. 真正的 Plex 多级文件夹浏览与按剧聚合
- **原生目录树直连**：直接对接 Plex `/library/sections/{id}/folder` 目录接口，支持多级子文件夹深入浏览与顶部面包屑快速跳转。
- **三种目录连播模式**：支持 **当前文件夹顺序连播**、**当前文件夹随机播放**、**含子目录递归连播**。
- **文件夹「按剧聚合」视图**：支持将同一目录下的多集文件（`文件名.S01.E01 ~ Exx`）自动合并为单张短剧封面卡，同时支持文件名正逆序、最新添加、时长排序及网格/列表切换。

### 3. 全视频常驻进度控制、最高 `3.0x` 倍速与 HLS 转码兼容
- **无限制精准进度调节**：所有时长视频均常驻底部交互进度条（基于 Pointer Events + Pointer Capture，完美适配 Android 触屏与桌面鼠标拖拽），并支持**在画面任意位置左右横滑快进/快退**（自动清屏实时预览目标时间）。
- **最高 `3.0x` 倍速与丰富手势**：提供 `0.75x ~ 3.0x` 共 7 档常驻倍速菜单，支持**长按画面 `3.0x` 极速推进**、画面左右双击 ±10 秒、中央双击红心收藏（双向同步至 Plex 服务器 `PlexTok-Favorites` 播放列表）、`0% ~ 100%` 音量百分比滑块与全屏沉浸模式。
- **原画直连 + HLS 智能回退**：默认优先 **Direct Play 原画直连**（零转码负载、毫秒级拖动响应）；遇到浏览器不原生支持的 MKV / HEVC 等编码封装时，自动无缝回退至 **Plex Universal Transcode (`hls.js`)**。

### 4. 媒体库可见性管理与灵活的登录/授权机制
- **自定义展示片库**：在「设置」页可直接勾选要展示的 Plex 视频媒体库；取消勾选的媒体库将在「文件夹」「发现」「搜索」页面全局隐藏。
- **双登录模式 + Android 原生授权自动跳回**：
  - **服务器地址 + `X-Plex-Token` 直连**（支持局域网 HTTP / 公网 HTTPS / Docker 内置反向代理）。
  - **Plex 官方账号 PIN OAuth 授权**：无需手查 Token，自动发现账号下所有内网/外网/中继服务器线路；Android 客户端采用 Chrome Custom Tabs + `plextok://auth-callback` Deep Link 与后台轮询双保险，授权完成自动关闭网页跳回应用，且支持随时手动关闭返回。
- **独立「记住登录凭据」选项**：登录时可自主选择临时会话登录（关闭即不保留凭据）或持久化保存（Android `@capacitor/preferences` 原生存储 + `localStorage` 双层持久化，支持多服务器一键切换）。
- **内置演示模式**：无需连接真实 Plex 服务器即可一键进入演示模式预览交互。

---

## 快速部署与使用

### 一、Docker / NAS 自建 Web 部署

#### 方式 1：标准源码构建启动（推荐）

```bash
git clone https://github.com/Huster1993/PlexTok.git
cd PlexTok
docker compose up -d --build
```

启动后浏览器访问 `http://<服务器IP>:8088` 即可使用。

如需**预配置默认 Plex 服务器**或开启**内置 Nginx 反向代理 (`/plex-proxy`)**（彻底解决浏览器 HTTPS/HTTP 混合内容与跨域限制），编辑 `docker-compose.yml` 取消注释对应环境变量：

```yaml
environment:
  - PLEX_URL=http://192.168.1.10:32400
  - PLEX_TOKEN=你的X-Plex-Token
  - PLEX_NAME=家里 NAS Plex
  - PLEX_PROXY=true
  - TZ=Asia/Shanghai
```

#### 方式 2：NAS 极速静态镜像部署（免 NAS 端拉取 npm 依赖）

如果 NAS 网络拉取 npm 较慢，可先在本地电脑执行 `npm ci && npm run build` 生成 `dist/`，再将目录上传至 NAS 执行：

```bash
docker compose -f docker-compose.nas.yml up -d --build
```

---

### 二、Android APK 编译打包

项目已内置 Capacitor 6 Android 工程（默认开启 `cleartext: true` 与挖孔全面屏沉浸适配，可直接连接局域网 `http://` Plex 服务器）。

#### 1. 本地命令行构建（需 Node.js 18+、JDK 17、Android SDK 34）

```bash
# 安装依赖并编译前端静态资源 + 同步至 Android 工程
npm install
npm run android:build

# 编译 Debug 测试包
cd android && ./gradlew assembleDebug
```

如需编译**正式签名 Release APK**，在 `android/keystore.properties`（已被 `.gitignore` 忽略，不会上传仓库）中配置你的签名证书信息：

```properties
storeFile=your-release-key.jks
storePassword=你的证书密码
keyAlias=你的别名
keyPassword=你的密钥密码
```

然后执行：

```bash
cd android && ./gradlew assembleRelease
```

生成的签名安装包位于：`android/app/build/outputs/apk/release/app-release.apk`。

#### 2. GitHub Actions 云端自动打包

将代码推送到 GitHub 后，打开仓库 **Actions → Build Android APK → Run workflow**（或推送 `v*` 标签），即可在云端自动编译并下载 APK 产物。

---

### 三、本地开发调试

```bash
npm install
npm run dev
```

---

## 手势与快捷键速查

| 操作场景 | 触屏手势 (Android / 手机) | 桌面端鼠标 / 键盘快捷键 |
| :--- | :--- | :--- |
| **暂停 / 播放** | 单击画面中央 | 单击画面 / `Space` 空格键 |
| **切换上 / 下一个视频** | 上下滑动切集 / 蓝牙耳机上一曲下一曲 | 鼠标滚轮 / `↑` `↓` 方向键 |
| **精准调节进度** | 拖拽底部进度条 / **画面任意位置左右横滑** | 点击或拖拽进度条 / `←` `→` (±5 秒) |
| **快退 / 快进 10 秒** | 双击画面左侧 / 右侧区域 | 双击画面左侧 / 右侧区域 |
| **红心收藏** | 双击画面中央 / 点击收藏图标 | 双击画面中央 / 点击收藏图标 |
| **极速倍速播放** | **长按画面触发 `3.0x` 倍速**（松手恢复） | 控制栏选择 `0.75x ~ 3.0x` 倍速 |
| **纯清屏 / 全屏 / 静音** | 点击底部控制栏对应图标 | `C` 清屏 / `F` 全屏 / `M` 静音 |

---

## 技术栈

- **前端框架**：React 18 + TypeScript + Vite 5
- **样式与图标**：Tailwind CSS 3 + Lucide Icons
- **状态与存储**：Zustand 5 + `@capacitor/preferences` / `localStorage`
- **流媒体引擎**：HTML5 `<video>` Direct Play + `hls.js` (Plex Universal Transcode)
- **移动端容器**：Capacitor 6 (`@capacitor/android`, `@capacitor/app`, `@capacitor/browser`, `@capacitor/status-bar`)
- **容器化部署**：Docker Multi-stage Build + Nginx Alpine (支持运行时环境变量注入与反向代理)

---

## 致谢

- **[EmbyTok](https://github.com/migumigu/EmbyTok)**：感谢 EmbyTok 提供的媒体库刷短视频交互灵感与接口思路参考。
- **[Plex Media Server](https://www.plex.tv/)**：强大的个人流媒体服务器平台。
