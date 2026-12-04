/// <reference lib="webworker" />

const worker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
const SHELL_CACHE = "cs-shell-v1";
const STATIC_CACHE = "cs-static-v1";
const MEDIA_CACHE = "cs-media-v1";
const FEED_CACHE = "cs-feeds-v1";
const VALID_CACHES = new Set([SHELL_CACHE, STATIC_CACHE, MEDIA_CACHE, FEED_CACHE]);

const SHELL_URL = new URL("/closed-snow", worker.location.origin).href;
const API_ORIGIN = "https://closed-snow.makon.dev";

/** @param {Response} response */
function isHtml(response) {
  return response.ok && !response.redirected &&
    response.headers.get("Content-Type")?.startsWith("text/html");
}

/**
 * @param {string} cacheName
 * @param {Request | string} key
 * @param {Response} response
 * @param {number} [limit]
 */
async function store(cacheName, key, response, limit) {
  const cache = await caches.open(cacheName);
  await cache.put(key, response);
  if (limit === undefined) return;
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)));
}

worker.addEventListener("install", (event) => {
  event.waitUntil(
    fetch(SHELL_URL, { cache: "reload" })
      .then((response) => {
        if (isHtml(response)) return store(SHELL_CACHE, SHELL_URL, response);
      })
      .catch(() => {})
      .then(() => worker.skipWaiting()),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith("cs-") && !VALID_CACHES.has(key))
        .map((key) => caches.delete(key))))
      .then(() => worker.clients.claim()),
  );
});

/**
 * @param {string} cacheName
 * @param {Request | string} key
 */
function read(cacheName, key) {
  return caches.match(key, { cacheName }).catch(() => undefined);
}

/**
 * @param {FetchEvent} event
 * @param {Promise<{response: Response, update?: Promise<unknown>}>} result
 */
function respond(event, result) {
  event.respondWith(result.then(({ response }) => response));
  event.waitUntil(result.then(({ update }) => update).catch(() => {}));
}

/**
 * @param {Request} request
 * @param {boolean} forceUpdate
 */
async function serveShell(request, forceUpdate) {
  const cached = forceUpdate ? undefined : await read(SHELL_CACHE, SHELL_URL);
  const network = fetch(request)
    .then((response) => {
      if (!isHtml(response)) return { response };
      if (forceUpdate) {
        return {
          response,
          update: caches.open(SHELL_CACHE).then((cache) => cache.delete(SHELL_URL)).catch(() => {}),
        };
      }
      const update = request.url === SHELL_URL
        ? store(SHELL_CACHE, SHELL_URL, response.clone()).catch(() => {})
        : undefined;
      return { response, update };
    });
  if (cached) return { response: cached, update: network.then(({ update }) => update) };
  return network.catch(() => ({ response: new Response("Offline", { status: 503 }) }));
}

/**
 * @param {Request} request
 * @param {string} cacheName
 * @param {number} limit
 */
async function serveAsset(request, cacheName, limit) {
  const cached = await read(cacheName, request);
  if (cached) return { response: cached };

  const response = await fetch(request);
  const update = response.ok && response.status !== 206
    ? store(cacheName, request, response.clone(), limit).catch(() => {})
    : undefined;
  return { response, update };
}

/** @param {Request} request */
async function serveFeed(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      return {
        response,
        update: store(FEED_CACHE, request, response.clone()).catch(() => {}),
      };
    }
    return { response: (await read(FEED_CACHE, request)) ?? response };
  } catch (error) {
    const cached = await read(FEED_CACHE, request);
    if (cached) return { response: cached };
    throw error;
  }
}

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("Range")) return;
  const url = new URL(request.url);

  if (url.origin === worker.location.origin) {
    if (
      request.mode === "navigate" && url.pathname === "/closed-snow" &&
      request.headers.get("Accept")?.includes("text/html")
    ) {
      respond(event, serveShell(request, url.searchParams.has("cs_refresh")));
    } else if (url.pathname.startsWith("/_next/static/")) {
      respond(event, serveAsset(request, STATIC_CACHE, 80));
    }
    return;
  }

  if (url.origin !== API_ORIGIN) return;
  if (/^\/assets\/[a-f0-9]{64}\.(jpg|avif|webp|png|svg)$/.test(url.pathname)) {
    respond(event, serveAsset(request, MEDIA_CACHE, 160));
  } else if (/^\/v1\/(current|morning|conditions|roads|brief|forecast)\.json$/.test(url.pathname)) {
    respond(event, serveFeed(request));
  }
});
