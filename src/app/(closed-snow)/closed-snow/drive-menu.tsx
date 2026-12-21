"use client";

import { useRef, type ReactElement } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronRight, ExternalLink } from "lucide-react";
import type { RecordAnalyticsAction } from "@/lib/closed-snow-analytics";
import type { ResortRoadEntry } from "@/lib/closed-snow-roads";
import {
  driveTrendLabel,
  formatDriveMinutes,
  type DriveTrendLevel,
} from "@/lib/closed-snow-road-display";
import { appleMapsUrl, googleMapsUrl, shortStamp } from "./resort-format";
import styles from "./resort-cards.module.css";

export function DriveMenu({
  trigger,
  focusFirstItem,
  resortId,
  name,
  mapsQuery,
  originName,
  now,
  road,
  drive,
  roadTags,
  delayText,
  trendLevel,
  onOpenDetails,
  recordAction,
}: {
  trigger: ReactElement;
  focusFirstItem: boolean;
  resortId: string;
  name: string;
  mapsQuery?: string;
  originName: string;
  now: number;
  road: ResortRoadEntry["road"] | null;
  drive: ResortRoadEntry["drive"];
  roadTags: string[];
  delayText: string | null;
  trendLevel: DriveTrendLevel | null;
  onOpenDetails?: () => void;
  recordAction: RecordAnalyticsAction;
}) {
  const focusOnMount = useRef(focusFirstItem);
  return (
    <Menu.Root
      modal={false}
      defaultOpen
      onOpenChange={(open) => {
        if (open) recordAction("drive_menu_open", resortId);
      }}
    >
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          onFocus={(event) => {
            if (!focusOnMount.current || event.target !== event.currentTarget)
              return;
            focusOnMount.current = false;
            event.currentTarget
              .querySelector<HTMLElement>('[role="menuitem"]')
              ?.focus();
          }}
          align="end"
          sideOffset={6}
          className={styles.driveMenu}
          onClick={(event) => event.stopPropagation()}
        >
          <Menu.Label className={styles.driveMenuLabel}>
            Directions · {name}
          </Menu.Label>
          {(drive !== null || roadTags.length > 0) && (
            <div className={styles.driveMenuMeta}>
              {drive && (
                <span>
                  From {originName}: {formatDriveMinutes(drive.travelSeconds)}
                  {delayText ? ` (${delayText})` : ""}
                  {trendLevel ? ` · ${driveTrendLabel(trendLevel)}` : ""} ·{" "}
                  {shortStamp(drive.capturedAt, now)}
                </span>
              )}
              {roadTags.length > 0 && <span>{roadTags.join(" · ")}</span>}
            </div>
          )}
          {onOpenDetails && (
            <Menu.Item
              className={styles.driveMenuItem}
              onSelect={onOpenDetails}
            >
              <span>Traffic trend &amp; alerts</span>
              <ChevronRight size={13} aria-hidden="true" />
            </Menu.Item>
          )}
          <Menu.Item asChild className={styles.driveMenuItem}>
            <a
              href={appleMapsUrl(resortId, name, mapsQuery)}
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                recordAction("directions_click", `${resortId}:apple`)
              }
            >
              <span>Apple Maps</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </Menu.Item>
          <Menu.Item asChild className={styles.driveMenuItem}>
            <a
              href={googleMapsUrl(resortId, name, mapsQuery)}
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                recordAction("directions_click", `${resortId}:google`)
              }
            >
              <span>Google Maps</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </Menu.Item>
          {road && road.alerts.length > 0 && (
            <Menu.Item asChild className={styles.driveMenuItem}>
              <a
                href="https://maps.cotrip.org/"
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  recordAction("directions_click", `${resortId}:cotrip`)
                }
              >
                <span>COtrip alerts ({road.alerts.length})</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </Menu.Item>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
