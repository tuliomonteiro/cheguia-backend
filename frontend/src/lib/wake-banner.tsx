"use client";

import { useEffect, useSyncExternalStore } from "react";
import { warmUp } from "./api";
import { useMessages } from "./i18n";
import * as wakeStore from "./wake-store";

/**
 * Explains the pause when the API is booting, and starts that boot on mount
 * so the instance is usually up by the time the first form is submitted.
 *
 * Renders nothing when the API is already awake, which is the normal case.
 */
export function WakeBanner() {
  const waking = useSyncExternalStore(
    wakeStore.subscribe,
    wakeStore.isWaking,
    // Prerendered output is built with the API asleep; the client decides.
    () => false,
  );
  const messages = useMessages();

  useEffect(() => {
    void warmUp();
  }, []);

  if (!waking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-sm text-amber-900"
    >
      {messages.apiWaking}
    </div>
  );
}
