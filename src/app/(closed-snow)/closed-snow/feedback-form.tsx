"use client";

import dynamic from "next/dynamic";
import {
  type FormEvent,
  type KeyboardEvent,
  useRef,
  useState,
} from "react";
import { MessageSquarePlus } from "lucide-react";
import { readAnalyticsVisitorId, type RecordAnalyticsAction } from "@/lib/closed-snow-analytics";
import { CLOSED_SNOW_ORIGIN } from "@/lib/closed-snow-display";
import styles from "./snow.module.css";

const FeedbackDialog = dynamic(
  () => import("./snow-dialog").then((mod) => mod.SnowDialog),
  { ssr: false },
);

const kinds = [
  { value: "other", label: "Note" },
  { value: "feature", label: "Feature" },
  { value: "bug", label: "Bug" },
] as const;

type FeedbackKind = (typeof kinds)[number]["value"];

export function FeedbackForm({
  context,
  recordAction,
}: {
  recordAction?: RecordAnalyticsAction;
  context?: { mode: string; filters: string };
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>("other");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setStatus(null);
    const trimmed = message.trim();
    const trimmedEmail = email.trim();
    const visitorId = readAnalyticsVisitorId();
    const viewport =
      typeof window !== "undefined"
        ? `${window.innerWidth}x${window.innerHeight}`
        : "";
    const meta = [
      context?.mode ? `view:${context.mode}` : null,
      context?.filters ? `filters:${context.filters}` : null,
      viewport || null,
    ]
      .filter(Boolean)
      .join(" · ");
    const suffix = meta ? `\n\n[${meta}]` : "";
    const payloadMessage =
      trimmed.length + suffix.length <= 2000 ? `${trimmed}${suffix}` : trimmed;
    try {
      const response = await fetch(`${CLOSED_SNOW_ORIGIN}/v1/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({
          kind,
          message: payloadMessage,
          ...(trimmedEmail ? { email: trimmedEmail } : {}),
          ...(visitorId ? { visitorId } : {}),
        }),
      });
      if (response.ok) {
        recordAction?.("feedback_submit", kind);
        setMessage("");
        setEmail("");
        setStatus({ text: "Thanks. Your note is saved.", tone: "ok" });
        return;
      }
      const result: unknown = await response.json().catch(() => null);
      setStatus({
        text:
          result &&
          typeof result === "object" &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : "Could not confirm the submission. Please try again.",
        tone: "error",
      });
    } catch {
      setStatus({
        text: "Could not confirm the submission. Please try again.",
        tone: "error",
      });
    } finally {
      setPending(false);
    }
  }

  function onTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={styles.feedbackFab}
        aria-haspopup="dialog"
        aria-label="Send feedback"
        title="Send feedback"
        onClick={() => {
          recordAction?.("feedback_open", "fab");
          setStatus(null);
          setOpen(true);
        }}
      >
        <MessageSquarePlus size={18} aria-hidden="true" />
        <span className={styles.feedbackFabLabel}>Feedback</span>
      </button>
      {open && (
        <FeedbackDialog
          className={styles.feedbackDialog}
          title="Send feedback"
          description="Quick note, idea, or bug for Closed Snow."
          onClose={() => setOpen(false)}
          restoreFocus={() => trigger.current?.focus()}
        >

          <div className={styles.viewerBody}>
            <form
              ref={formRef}
              method="post"
              className={styles.feedbackForm}
              onSubmit={submit}
            >
              <fieldset>
                <div
                  className={styles.feedbackKinds}
                  role="group"
                  aria-label="Note type"
                >
                  {kinds.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={kind === option.value}
                      onClick={() => setKind(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <label htmlFor="snow-feedback-message" className={styles.srOnly}>
                  Your note
                </label>
                <textarea
                  name="message"
                  id="snow-feedback-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  onKeyDown={onTextareaKeyDown}
                  placeholder="What would make Closed Snow better?"
                  minLength={5}
                  maxLength={2000}
                  rows={3}
                  autoFocus
                  required
                />
                <label htmlFor="snow-feedback-email" className={styles.srOnly}>
                  Email (optional)
                </label>
                <input
                  type="email"
                  name="email"
                  id="snow-feedback-email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Email (optional — if you want a reply)"
                  maxLength={254}
                />
                <div className={styles.feedbackActions}>
                  <button
                    type="submit"
                    className={styles.feedbackSubmit}
                    disabled={pending}
                  >
                    {pending ? "Sending…" : "Send note"}
                  </button>
                  {status?.tone === "ok" && (
                    <button
                      type="button"
                      className={styles.feedbackDone}
                      onClick={() => setOpen(false)}
                    >
                      Done
                    </button>
                  )}
                </div>
              </fieldset>
              {status && (
                <p
                  role="status"
                  className={
                    status.tone === "ok"
                      ? styles.feedbackOk
                      : styles.feedbackError
                  }
                >
                  {status.text}
                </p>
              )}
            </form>
          </div>
        </FeedbackDialog>
      )}
    </>
  );
}
