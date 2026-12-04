"use client";

import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import styles from "./snow.module.css";

export function SnowDialog({
  children,
  className,
  onClose,
  restoreFocus,
  title,
  description,
}: {
  children: ReactNode;
  className?: string;
  title: string;
  description: ReactNode;
  onClose: () => void;
  restoreFocus: () => void;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={styles.viewerOverlay} />
        <Dialog.Content
          data-slot="dialog-content"
          className={
            className ? `${styles.viewer} ${className}` : styles.viewer
          }
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
        >
          <span className={styles.viewerHandle} aria-hidden="true" />
          <header className={styles.viewerHeader}>
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Description>{description}</Dialog.Description>
          </header>
          {children}
          <Dialog.Close data-slot="dialog-close" aria-label="Close">
            <X size={16} aria-hidden="true" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
