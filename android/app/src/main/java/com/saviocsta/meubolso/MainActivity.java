package com.saviocsta.meubolso;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String APP_BASE_URL = "https://meu-bolso-sigma-five.vercel.app";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });

        handleAuthDeepLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAuthDeepLink(intent);
    }

    private void handleAuthDeepLink(Intent intent) {
        if (intent == null || intent.getData() == null) {
            return;
        }
        Uri data = intent.getData();
        if (!"meubolso".equals(data.getScheme()) || !"auth".equals(data.getHost())) {
            return;
        }

        String code = data.getQueryParameter("code");
        String erro = data.getQueryParameter("erro");
        String nextRaw = data.getQueryParameter("next");
        String safeNext =
            (nextRaw != null && nextRaw.startsWith("/") && !nextRaw.startsWith("//"))
                ? nextRaw
                : "/inicio";

        final String targetUrl;
        if (code != null && !code.isEmpty()) {
            targetUrl =
                APP_BASE_URL +
                "/auth/callback?code=" +
                Uri.encode(code) +
                "&next=" +
                Uri.encode(safeNext);
        } else if (erro != null && !erro.isEmpty()) {
            targetUrl = APP_BASE_URL + "/entrar?erro=" + Uri.encode(erro);
        } else {
            return;
        }

        // Limpa os dados do intent para não reprocessar ao girar a tela
        intent.setData(null);

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.post(() -> webView.loadUrl(targetUrl));
        }
    }
}
