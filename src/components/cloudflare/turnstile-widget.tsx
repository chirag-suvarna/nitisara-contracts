"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    action: string;
    appearance: "interaction-only";
    theme: "dark";
    size: "normal";
    "response-field": false;
    callback: (token: string) => void;
    "error-callback": () => void;
    "expired-callback": () => void;
    "timeout-callback": () => void;
    "unsupported-callback": () => void;
  }) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type TurnstileWidgetProps = {
  action: string;
  siteKey: string;
  onToken: (token: string | null) => void;
  onUnavailable?: () => void;
};

export function TurnstileWidget({ action, siteKey, onToken, onUnavailable }: TurnstileWidgetProps) {
  const host = useRef<HTMLDivElement>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (window.turnstile) setScriptReady(true);
  }, []);

  useEffect(() => {
    if (!scriptReady || !host.current) return;
    const turnstile = window.turnstile;
    if (!turnstile) {
      setUnavailable(true);
      onUnavailable?.();
      return;
    }

    let active = true;
    let widgetId: string | undefined;
    function invalidate() {
      if (active) onToken(null);
    }
    function fail() {
      if (!active) return;
      invalidate();
      setUnavailable(true);
      onUnavailable?.();
    }

    try {
      widgetId = turnstile.render(host.current, {
        sitekey: siteKey,
        action,
        appearance: "interaction-only",
        theme: "dark",
        size: "normal",
        "response-field": false,
        callback: (token) => {
          if (!active) return;
          setUnavailable(false);
          onToken(token);
        },
        "error-callback": () => {
          fail();
        },
        "expired-callback": invalidate,
        "timeout-callback": invalidate,
        "unsupported-callback": fail,
      });
    } catch {
      fail();
    }

    return () => {
      active = false;
      onToken(null);
      if (widgetId !== undefined) turnstile.remove(widgetId);
    };
  }, [action, onToken, onUnavailable, scriptReady, siteKey]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onError={() => {
          setUnavailable(true);
          onUnavailable?.();
        }}
      />
      <div ref={host} />
      {unavailable ? <p role="status">The security check failed to load. Reload the page to try again.</p> : null}
    </>
  );
}
