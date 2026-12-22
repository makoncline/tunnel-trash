"use client";

import { useEffect, useRef } from "react";
import type { PWAInstallElement } from "@khmyznikov/pwa-install";
import { isStandalone } from "./pwa-platform";

const theme = {
  "--background-color": "#111516",
  "--text-color-normal": "#f5f2e8",
  "--text-color-description": "#c7c4bb",
  "--border-bottom-color": "#393e40",
  "--touch-header-color": "#393e40",
};

const choiceEvents = [
  "pwa-user-choice-result-event",
  "pwa-install-how-to-event",
  "pwa-install-success-event",
];

export default function PwaInstallPrompt({
  request,
  nativePrompt,
  onChoice,
  onUnavailable,
}: {
  request: number;
  nativePrompt: Event | null;
  onChoice: () => void;
  onUnavailable: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const installer = useRef<Promise<PWAInstallElement | undefined>>(null);

  useEffect(() => {
    const container = host.current;
    if (!container) return;

    let active = true;
    let element: PWAInstallElement | undefined;
    installer.current = import("@khmyznikov/pwa-install").then(async () => {
      if (!active || isStandalone()) return;

      element = document.createElement("pwa-install") as PWAInstallElement;
      element.manifestUrl = "/closed-snow.webmanifest?v=3";
      element.name = "Closed Snow";
      element.description = "Check Colorado resort snow stakes before you drive.";
      element.icon = "/closed-snow-icon-192.png?v=2";
      element.installDescription = "Save Closed Snow as an app for one-tap morning stake checks.";
      element.disableScreenshots = true;
      element.manualApple = true;
      element.manualChrome = true;
      element.manualHowTo = true;
      element.styles = theme;
      for (const event of choiceEvents) element.addEventListener(event, onChoice);
      element.addEventListener("pwa-install-fail-event", onUnavailable);
      container.append(element);
      await element.updateComplete;
      if (!active) return;

      // The Chromium template does not apply the component's styles property.
      const style = document.createElement("style");
      style.textContent = `#pwa-install-element .install-dialog.chrome {${Object.entries(theme)
        .map(([name, value]) => `${name}:${value}`).join(";")}}`;
      element.shadowRoot?.append(style);
      return element;
    }).catch(() => {
      if (active) onUnavailable();
      return undefined;
    });
    return () => {
      active = false;
      element?.remove();
      installer.current = null;
    };
  }, [onChoice, onUnavailable]);

  useEffect(() => {
    let active = true;
    void installer.current?.then((element) => {
      if (active && element) {
        element.externalPromptEvent = nativePrompt as PWAInstallElement["externalPromptEvent"];
      }
    });
    return () => { active = false; };
  }, [nativePrompt]);

  useEffect(() => {
    let active = true;
    void installer.current?.then((element) => {
      if (active && !isStandalone()) element?.showDialog(true);
    });
    return () => { active = false; };
  }, [request]);

  return <div ref={host} style={{ display: "contents" }} />;
}
