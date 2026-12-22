import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.plextok.app',
  appName: 'PlexTok',
  webDir: 'dist',
  server: {
    // Use http scheme on Android so LAN http:// Plex servers don't trigger Mixed Content blocks.
    // Do NOT set allowNavigation: ['*'] so external OAuth URLs never hijack the main app WebView.
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#09090B',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#09090B',
      overlaysWebView: true,
    },
  },
};

export default config;
