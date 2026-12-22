package com.plextok.app;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Dark cinema background so Xiaomi 14 Pro AMOLED never flashes white
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#09090B"));
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.parseColor("#09090B"));

        // Extend vertical video seamlessly into top punch-hole camera cutout area
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        // Configure Chromium WebView for instant unmuted video playback & LAN HTTP Plex streaming
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setBackgroundColor(Color.parseColor("#09090B"));
            WebSettings ws = webView.getSettings();
            ws.setMediaPlaybackRequiresUserGesture(false);
            ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            ws.setDomStorageEnabled(true);
            ws.setDatabaseEnabled(true);

            // Allow OAuth PIN poller to bring MainActivity straight back to foreground
            // once plex.tv confirms token authorization
            webView.addJavascriptInterface(
                new Object() {
                    @JavascriptInterface
                    public void bringToFront() {
                        runOnUiThread(() -> {
                            try {
                                Intent intent = new Intent(MainActivity.this, MainActivity.class);
                                intent.addFlags(
                                    Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP
                                );
                                startActivity(intent);
                            } catch (Exception ignored) {
                                // Ignore if restricted by OS background rules
                            }
                        });
                    }
                },
                "PlexTokNative"
            );
        }
    }
}
