package com.saviocsta.meubolso;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebBackForwardList;
import android.webkit.WebHistoryItem;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.concurrent.Executor;

public class MainActivity extends BridgeActivity {
    private static final String APP_BASE_URL = "https://meu-bolso-sigma-five.vercel.app";
    private boolean biometricUnlockedThisSession = false;
    private boolean biometricPromptInFlight = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(MeuBolsoNativePlugin.class);
        super.onCreate(savedInstanceState);

        WebView initialWebView = getBridge() != null ? getBridge().getWebView() : null;
        if (initialWebView != null) {
            WebSettings settings = initialWebView.getSettings();
            String currentUa = settings.getUserAgentString();
            if (currentUa != null && !currentUa.contains("MeuBolsoAndroid")) {
                settings.setUserAgentString(currentUa + " MeuBolsoAndroid");
            }
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && canSafelyGoBack(webView)) {
                    webView.goBack();
                } else {
                    moveTaskToBack(true);
                }
            }
        });

        handleIncomingDeepLink(getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        enforceBiometricIfEnabled();
    }

    @Override
    public void onStop() {
        super.onStop();
        // Ao enviar o app para segundo plano, exige biometria novamente ao retornar
        biometricUnlockedThisSession = false;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingDeepLink(intent);
    }

    @SuppressWarnings("deprecation")
    private void enforceBiometricIfEnabled() {
        SharedPreferences prefs = getSharedPreferences(
            MeuBolsoNativePlugin.SECURITY_PREFS,
            Context.MODE_PRIVATE
        );
        boolean enabled = prefs.getBoolean(MeuBolsoNativePlugin.KEY_BIOMETRIC_ENABLED, false);
        if (!enabled || biometricUnlockedThisSession || biometricPromptInFlight) {
            setWebViewVisible(true);
            return;
        }

        if (!MeuBolsoNativePlugin.isDeviceAuthenticationAvailable(this)) {
            // Aparelho não possui biometria nem bloqueio de tela configurado — não trava o usuário
            setWebViewVisible(true);
            return;
        }

        setWebViewVisible(false);
        biometricPromptInFlight = true;

        try {
            Executor executor = ContextCompat.getMainExecutor(this);
            BiometricPrompt prompt = new BiometricPrompt(
                this,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        biometricPromptInFlight = false;
                        biometricUnlockedThisSession = true;
                        setWebViewVisible(true);
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        biometricPromptInFlight = false;
                        // Se o usuário cancelar, fecha a tela para proteger os dados
                        finish();
                    }
                }
            );

            BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Desbloquear Meu Bolso")
                .setSubtitle("Confirme sua identidade para acessar suas finanças");

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setAllowedAuthenticators(
                    BiometricManager.Authenticators.BIOMETRIC_WEAK |
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL
                );
            } else {
                // No Android 9 e 10 (API 28-29), combinar BIOMETRIC_WEAK | DEVICE_CREDENTIAL
                // lança IllegalArgumentException; setDeviceCredentialAllowed(true) suporta ambos.
                builder.setDeviceCredentialAllowed(true);
            }

            prompt.authenticate(builder.build());
        } catch (Exception e) {
            biometricPromptInFlight = false;
            setWebViewVisible(true);
        }
    }

    private boolean canSafelyGoBack(WebView webView) {
        if (!webView.canGoBack()) {
            return false;
        }
        String currentUrl = webView.getUrl();
        if (currentUrl != null) {
            Uri currentUri = Uri.parse(currentUrl);
            String currentPath = currentUri.getPath();
            if ("/inicio".equals(currentPath) || "/entrar".equals(currentPath)) {
                return false;
            }
        }
        WebBackForwardList history = webView.copyBackForwardList();
        int prevIndex = history.getCurrentIndex() - 1;
        if (prevIndex >= 0) {
            WebHistoryItem prevItem = history.getItemAtIndex(prevIndex);
            if (prevItem != null && prevItem.getUrl() != null) {
                String prevPath = Uri.parse(prevItem.getUrl()).getPath();
                if (prevPath == null || prevPath.isEmpty() || "/".equals(prevPath)) {
                    return false;
                }
            }
        }
        return true;
    }

    private void setWebViewVisible(boolean visible) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.setVisibility(visible ? View.VISIBLE : View.INVISIBLE);
        }
    }

    private void handleIncomingDeepLink(Intent intent) {
        if (intent == null || intent.getData() == null) {
            return;
        }
        Uri data = intent.getData();
        if (!"meubolso".equals(data.getScheme())) {
            return;
        }

        String host = data.getHost();
        final String targetUrl;

        if ("auth".equals(host)) {
            String code = data.getQueryParameter("code");
            String erro = data.getQueryParameter("erro");
            String nextRaw = data.getQueryParameter("next");
            String safeNext =
                (nextRaw != null && nextRaw.startsWith("/") && !nextRaw.startsWith("//"))
                    ? nextRaw
                    : "/inicio";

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
        } else if ("app".equals(host)) {
            String path = data.getPath();
            String safePath =
                (path != null && path.startsWith("/") && !path.startsWith("//"))
                    ? path
                    : "/inicio";
            String query = data.getEncodedQuery();
            targetUrl = APP_BASE_URL + safePath + (query != null && !query.isEmpty() ? "?" + query : "");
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
