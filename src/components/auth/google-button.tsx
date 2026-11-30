"use client";

import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { useState, useTransition } from "react";
import {
  getGoogleOAuthUrlForNativeAppAction,
  signInWithGoogleAction,
} from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function GoogleAuthButton({
  label = "Continuar com Google",
}: {
  label?: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleClick() {
    setErrorMessage(null);
    startTransition(async () => {
      const isNative =
        typeof window !== "undefined" && Capacitor.isNativePlatform();

      if (isNative) {
        const result = await getGoogleOAuthUrlForNativeAppAction();
        if (!result.ok || !result.oauthUrl) {
          setErrorMessage(
            result.message ?? "Não foi possível iniciar o login com Google.",
          );
          return;
        }
        try {
          await Browser.open({
            url: result.oauthUrl,
            toolbarColor: "#0B1120",
            presentationStyle: "popover",
          });
        } catch {
          window.location.href = result.oauthUrl;
        }
        return;
      }

      const result = await signInWithGoogleAction();
      if (result && !result.ok && result.message) {
        setErrorMessage(result.message);
      }
    });
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        fullWidth
        loading={isPending}
        onClick={handleClick}
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28a12 12 0 0 0 0 10.76l4-3.1Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
          />
        </svg>
        {label}
      </Button>
      {errorMessage && <Alert variant="error">{errorMessage}</Alert>}
    </div>
  );
}
