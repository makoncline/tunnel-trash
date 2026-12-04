"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import styles from "./snow.module.css";
import { isAppleMobile, isStandalone } from "./pwa-platform";

const PwaInstallPrompt = dynamic(() => import("./pwa-install-prompt"), { ssr: false });
const visitsKey = "closed-snow:install-visits";
const sessionKey = "closed-snow:install-session";
const offeredKey = "closed-snow:install-offered";

function skipAutoOffer() {
  try {
    localStorage.setItem(offeredKey, "1");
  } catch {}
}

function isRepeatMobileVisit() {
  if (!isAppleMobile() && !/Android/i.test(navigator.userAgent)) return false;

  try {
    let visits = Number(localStorage.getItem(visitsKey)) || 0;
    if (!sessionStorage.getItem(sessionKey)) {
      localStorage.setItem(visitsKey, String(++visits));
      sessionStorage.setItem(sessionKey, "1");
    }
    return visits >= 2 && !localStorage.getItem(offeredKey);
  } catch {
    return false;
  }
}

const STRIPE_SUPPORT_URL = "https://profile.stripe.com/@makoncline";

export function SupportFooter({ shirtPrice }: { shirtPrice: string }) {
  const [showInstall, setShowInstall] = useState(false);
  const [request, setRequest] = useState(0);
  const [nativePrompt, setNativePrompt] = useState<Event | null>(null);
  const [installUnavailable, setInstallUnavailable] = useState(false);
  const openInstall = useCallback(() => {
    setInstallUnavailable(false);
    setRequest((count) => count + 1);
  }, []);
  const showInstallHelp = useCallback(() => setInstallUnavailable(true), []);

  useEffect(() => {
    if (isStandalone()) return;
    const capturePrompt = (event: Event) => {
      event.preventDefault();
      setNativePrompt(event);
    };
    const onInstalled = () => {
      skipAutoOffer();
      setRequest(0);
      setNativePrompt(null);
    };
    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", onInstalled);

    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        setShowInstall(!isStandalone());
        if (isStandalone()) return;
        const force = new URLSearchParams(location.search).get("install_hint") === "1";
        if (force || isRepeatMobileVisit()) {
          if (!force) skipAutoOffer();
          openInstall();
        }
      });
    });

    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [openInstall]);

  return (
    <aside className={styles.supportCard} aria-label="Support Closed Snow">
      <Link href="/" className={styles.supportMedia}>
        <Image
          src="/assets/back_large.png"
          alt="Tunnel Trash Eisenhower Tee"
          width={88}
          height={88}
          className={styles.supportImage}
        />
      </Link>
      <div className={styles.supportBody}>
        <h2 className={styles.supportTitle}>Support Closed Snow</h2>
        <p className={styles.supportText}>
          Free Colorado snow stakes, forecasts, and morning briefs. Grab an Eisenhower
          Tee or leave a tip to help keep it running.
        </p>
      </div>
      <div className={styles.supportActions}>
        <Link href="/" className={styles.supportPrimary}>
          Eisenhower Tee · ${shirtPrice}
        </Link>
        <a
          href={STRIPE_SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.supportSecondary}
        >
          Leave a tip
          <ExternalLink size={12} aria-hidden="true" />
        </a>
        <button
          type="button"
          className={`${styles.supportSecondary} ${styles.installButton}`}
          data-ready={showInstall}
          onClick={openInstall}
        >
          Install app
        </button>
      </div>
      {showInstall && request > 0 && (
        <PwaInstallPrompt
          request={request}
          nativePrompt={nativePrompt}
          onChoice={skipAutoOffer}
          onUnavailable={showInstallHelp}
        />
      )}
      {installUnavailable && (
        <p className={styles.supportText} role="status">
          Open your browser menu and look for Install app or Add to Home Screen.
        </p>
      )}
    </aside>
  );
}
