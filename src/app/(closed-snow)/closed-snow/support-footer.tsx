"use client";

import type { RecordAnalyticsAction } from "@/lib/closed-snow-analytics";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { SEO_RESORTS } from "@/lib/closed-snow-seo";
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
const VENMO_SUPPORT_URL = "https://venmo.com/u/MakonCline?txn=pay&note=Closed%20Snow";
const X_SUPPORT_URL = "https://x.com/makon___";

function VenmoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.35 3.1c.68 1.12.98 2.28.98 3.74 0 4.66-3.98 10.71-7.21 14.96H6.1L3.3 4.38l6.36-.61 1.48 11.88c1.38-2.24 3.08-5.76 3.08-8.16 0-1.3-.22-2.19-.58-2.92l5.71-1.47Z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.37 12.7c-.02-2.06 1.68-3.05 1.76-3.1-.96-1.4-2.45-1.59-2.98-1.61-1.27-.13-2.48.75-3.12.75-.65 0-1.64-.73-2.7-.71-1.39.02-2.67.81-3.39 2.05-1.45 2.51-.37 6.23 1.04 8.27.69 1 1.51 2.12 2.59 2.08 1.04-.04 1.43-.67 2.69-.67 1.25 0 1.61.67 2.71.65 1.12-.02 1.83-1.01 2.51-2.01.79-1.16 1.12-2.28 1.14-2.34-.03-.01-2.23-.86-2.25-3.36ZM14.32 6.66c.57-.69.96-1.65.85-2.61-.82.03-1.82.55-2.41 1.24-.53.61-.99 1.59-.87 2.53.92.07 1.86-.47 2.43-1.16Z" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

const TIP_PLATFORMS = [
  { id: "venmo", label: "Tip on Venmo (@MakonCline)", title: "Venmo · @MakonCline", href: VENMO_SUPPORT_URL, icon: <VenmoIcon /> },
  { id: "apple-pay", label: "Tip with Apple Pay via Stripe", title: "Apple Pay (Stripe)", href: STRIPE_SUPPORT_URL, icon: <AppleIcon /> },
  { id: "card", label: "Tip by card via Stripe", title: "Card (Stripe)", href: STRIPE_SUPPORT_URL, icon: <CreditCard size={16} aria-hidden="true" /> },
  { id: "x", label: "Tip on X (@makon___)", title: "X · @makon___", href: X_SUPPORT_URL, icon: <XIcon /> },
] as const;

export function SupportFooter({
  shirtPrice,
  recordAction,
}: {
  shirtPrice: string;
  recordAction?: RecordAnalyticsAction;
}) {
  const card = useRef<HTMLElement>(null);
  const viewed = useRef(false);
  useEffect(() => {
    if (!recordAction || viewed.current || !card.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (viewed.current || !entries.some((entry) => entry.intersectionRatio >= 0.25)) return;
      viewed.current = true;
      observer.disconnect();
      recordAction("support_view", "footer");
    }, { threshold: 0.25 });
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [recordAction]);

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
      recordAction?.("install_click", "installed");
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
          recordAction?.("install_click", "auto");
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
  }, [openInstall, recordAction]);

  return (
    <aside ref={card} className={styles.supportCard} aria-label="Support Closed Snow">
      <Link href="/" className={styles.supportMedia} onClick={() => recordAction?.("shirt_click", "image")}>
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
          Free Colorado snow stakes, forecasts, and snow briefs. Grab an Eisenhower
          Tee or leave a tip to help keep it running.
        </p>
      </div>
      <div className={styles.supportActions}>
        <Link href="/" className={styles.supportPrimary} onClick={() => recordAction?.("shirt_click", "button")}>
          Eisenhower Tee · ${shirtPrice}
        </Link>
        <button
          type="button"
          className={`${styles.supportSecondary} ${styles.installButton}`}
          data-ready={showInstall}
          onClick={() => {
            recordAction?.("install_click", "button");
            openInstall();
          }}
        >
          Install app
        </button>
      </div>
      <div className={styles.supportTips}>
        <span className={styles.supportTipLabel}>Leave a tip</span>
        <div className={styles.supportTipIcons}>
          {TIP_PLATFORMS.map((platform) => (
            <a
              key={platform.id}
              href={platform.href}
              onClick={() => recordAction?.("tip_click", platform.id)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={platform.label}
              title={platform.title}
              className={styles.supportTipIcon}
            >
              {platform.icon}
            </a>
          ))}
        </div>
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
      <nav className={styles.resortDirectory} aria-label="Colorado snow stake pages">
        {SEO_RESORTS.map((resort) => (
          <Link
            key={resort.id}
            href={`/closed-snow/${resort.id}`}
            onClick={() => recordAction?.("resort_link_click", `footer:${resort.id}`)}
            prefetch={false}
            className={styles.resortDirectoryLink}
          >
            {resort.name}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
