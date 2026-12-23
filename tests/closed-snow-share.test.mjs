import assert from "node:assert/strict";
import test from "node:test";
import {
  briefShareUrl,
  buildBriefShareData,
  buildResortShareData,
  resortShareUrl,
  triggerShare,
} from "../src/lib/closed-snow-share.ts";

test("share URLs and payloads send bare URL only with no extra text or title", () => {
  assert.equal(
    resortShareUrl("beaver-creek"),
    "https://www.tunnel-trash.com/closed-snow/beaver-creek",
  );
  assert.equal(
    resortShareUrl("custom-resort"),
    "https://www.tunnel-trash.com/closed-snow?resort=custom-resort",
  );
  assert.equal(briefShareUrl(), "https://www.tunnel-trash.com/closed-snow");

  const resort = buildResortShareData({
    resortId: "copper",
    name: "Copper Mountain",
  });
  assert.deepEqual(resort, {
    url: "https://www.tunnel-trash.com/closed-snow/copper",
  });

  const brief = buildBriefShareData();
  assert.deepEqual(brief, {
    url: "https://www.tunnel-trash.com/closed-snow",
  });
});

test("triggerShare passes url-only to navigator.share, respects AbortError, and falls back to clipboard", async () => {
  const payload = buildResortShareData({ resortId: "vail", name: "Vail" });

  let sharedWith = null;
  const shared = await triggerShare(payload, {
    share: async (data) => {
      sharedWith = data;
    },
    clipboard: { writeText: async () => { throw new Error("should not copy"); } },
  });
  assert.equal(shared, "shared");
  assert.deepEqual(sharedWith, { url: payload.url });

  const cancelled = await triggerShare(payload, {
    share: async () => {
      throw new DOMException("User cancelled", "AbortError");
    },
    clipboard: { writeText: async () => { throw new Error("should not copy on cancel"); } },
  });
  assert.equal(cancelled, "cancelled");

  let copiedText = null;
  const fallbackCopied = await triggerShare(payload, {
    share: async () => {
      throw new Error("Share unavailable");
    },
    clipboard: {
      writeText: async (text) => {
        copiedText = text;
      },
    },
  });
  assert.equal(fallbackCopied, "copied");
  assert.equal(copiedText, payload.url);

  let desktopCopied = null;
  const copied = await triggerShare(payload, {
    share: undefined,
    clipboard: {
      writeText: async (text) => {
        desktopCopied = text;
      },
    },
  });
  assert.equal(copied, "copied");
  assert.equal(desktopCopied, payload.url);
});
