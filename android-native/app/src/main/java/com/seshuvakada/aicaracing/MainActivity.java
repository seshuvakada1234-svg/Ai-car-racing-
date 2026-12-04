package com.seshuvakada.aicaracing;

import android.os.Bundle;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

/** Registers offline-only LAN host; online JS networking is unchanged. */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OfflineLanHostPlugin.class);
        super.onCreate(savedInstanceState);
        // The packaged app uses https://localhost. Only local HTTP/ws transport
        // is supported by the native LAN host (no Firebase or cloud dependency).
        getBridge().getWebView().getSettings().setMixedContentMode(
            WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        );
    }
}
