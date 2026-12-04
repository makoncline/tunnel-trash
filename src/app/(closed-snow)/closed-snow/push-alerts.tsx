"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { CLOSED_SNOW_ORIGIN } from "@/lib/closed-snow-display";
import { isAppleMobile, isStandalone } from "./pwa-platform";
import styles from "./snow.module.css";

const pushConfig = z.object({
  enabled: z.boolean().optional(),
  publicKey: z.string().optional(),
  vapidPublicKey: z.string().optional(),
  applicationServerKey: z.string().optional(),
});
const subscriptionResult = z.object({ id: z.string().min(1) });

const subscriptionKey = "closed-snow:push-subscription-id";
const unsubscribeKey = "closed-snow:push-pending-unsubscribe";

function stored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

function applicationServerKey(key: string) {
  const base64 = key.replaceAll("-", "+").replaceAll("_", "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

async function updateSubscription(action: "subscribe" | "unsubscribe", body: unknown) {
  const response = await fetch(`${CLOSED_SNOW_ORIGIN}/v1/push/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Push subscription request failed.");
  return response;
}

export default function PushAlerts() {
  const [status, setStatus] = useState("Checking push support…");
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [publicKey, setPublicKey] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [pendingEndpoint, setPendingEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [canBadge, setCanBadge] = useState(false);
  const [badgeStatus, setBadgeStatus] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setCanBadge(typeof navigator.setAppBadge === "function" &&
        typeof navigator.clearAppBadge === "function");
      if (isAppleMobile() && !isStandalone()) {
        setStatus("Add Closed Snow to your Home Screen, then open it there with ?alerts=1.");
        return;
      }
      if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
        setStatus("This browser does not support push alerts.");
        return;
      }

      let savedId: string | null = null;
      try {
        await navigator.serviceWorker.register("/closed-snow-sw.js", {
          scope: "/closed-snow",
        });
        const ready = await navigator.serviceWorker.ready;
        const saved = await ready.pushManager.getSubscription();
        if (controller.signal.aborted) return;
        setRegistration(ready);
        setSubscription(saved);
        savedId = saved ? stored(subscriptionKey) : null;
        setId(savedId);
        setPendingEndpoint(stored(unsubscribeKey));
        if (savedId) setStatus("Push alerts are enabled.");
        const response = await fetch(`${CLOSED_SNOW_ORIGIN}/v1/push-config.json`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (!response.ok) throw new Error("Push configuration is unavailable.");
        const config = pushConfig.parse(await response.json());
        const key = config.publicKey ?? config.vapidPublicKey ?? config.applicationServerKey;
        if (config.enabled === false || typeof key !== "string" || !key) {
          throw new Error("Push configuration is unavailable.");
        }
        if (controller.signal.aborted) return;
        setPublicKey(applicationServerKey(key));
        if (!savedId) setStatus("Enable alerts for this device.");
        setStatus(Notification.permission === "denied"
          ? "Allow notifications in your browser settings to enable alerts."
          : "Enable alerts on this device.");
      } catch {
        if (!controller.signal.aborted && !savedId) {
          setStatus("Push alerts are unavailable right now.");
        }
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  async function enable() {
    if (!registration || !publicKey) return;
    setBusy(true);
    try {
      if (Notification.permission !== "granted" &&
          await Notification.requestPermission() !== "granted") {
        setStatus("Allow notifications in your browser settings to enable alerts.");
        return;
      }
      const active = subscription ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      });
      setSubscription(active);
      const response = await updateSubscription("subscribe", active.toJSON());
      const result = subscriptionResult.parse(await response.json());
      store(subscriptionKey, result.id);
      setId(result.id);
      setStatus("Push alerts are enabled.");
    } catch {
      setStatus("Could not enable push alerts. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    const endpoint = pendingEndpoint ?? subscription?.endpoint;
    if (!endpoint) return;
    setBusy(true);
    try {
      if (!pendingEndpoint) {
        await subscription?.unsubscribe();
        store(unsubscribeKey, endpoint);
        store(subscriptionKey, null);
        setPendingEndpoint(endpoint);
        setSubscription(null);
        setId(null);
      }
      await updateSubscription("unsubscribe", { endpoint });
      store(unsubscribeKey, null);
      setPendingEndpoint(null);
      setStatus("Push alerts are disabled.");
    } catch {
      setStatus("Could not finish disabling push alerts. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function testBadge(count: 0 | 9) {
    try {
      if (count) await navigator.setAppBadge(count);
      else await navigator.clearAppBadge();
      setBadgeStatus(count ? "App badge set to 9." : "App badge cleared.");
    } catch {
      setBadgeStatus("App badging is unavailable on this device.");
    }
  }

  return (
    <section className={styles.alertsPanel} aria-labelledby="push-alerts-title">
      <h2 id="push-alerts-title">Push alerts</h2>
      <p role="status">{status}</p>
      {id && <p>Subscription ID <code>{id}</code></p>}
      <div className={styles.supportActions}>
        {publicKey && !id && !pendingEndpoint && (
          <button type="button" className={styles.supportSecondary} disabled={busy} onClick={enable}>
            Enable push alerts
          </button>
        )}
        {(subscription ?? pendingEndpoint) && (
          <button type="button" className={styles.supportSecondary} disabled={busy} onClick={disable}>
            Disable push alerts
          </button>
        )}
        {canBadge && (
          <>
            <button type="button" className={styles.supportSecondary} onClick={() => testBadge(9)}>
              Test badge (9)
            </button>
            <button type="button" className={styles.supportSecondary} onClick={() => testBadge(0)}>
              Clear badge
            </button>
          </>
        )}
      </div>
      {badgeStatus && <p role="status">{badgeStatus}</p>}
    </section>
  );
}
