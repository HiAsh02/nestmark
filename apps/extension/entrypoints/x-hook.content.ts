import { defineContentScript } from 'wxt/utils/define-content-script';
import { mergeMediaLists, type MediaItem } from '@nestmark/core';
import { isMediaPage } from '../lib/x-routes';
import { extractMediaFromGraphql, isRelevantGraphqlUrl } from '../lib/x-media';

const CAPTURE_SOURCE = 'nestmark-x-capture';
const CONTENT_SOURCE = 'nestmark-x-content';
const INSTALL_FLAG = '__nestmarkXMediaHookInstalled';

const capturedMedia = new Map<string, MediaItem[]>();

function postMedia(media: Record<string, MediaItem[]>): void {
  try {
    window.postMessage({ source: CAPTURE_SOURCE, type: 'MEDIA_CAPTURE', media }, '*');
  } catch {
    // Capturing media must never interfere with X's own page code.
  }
}

function inScope(): boolean {
  return isMediaPage(window.location.pathname);
}

function publish(payload: unknown): void {
  if (!inScope()) return;
  try {
    const media = extractMediaFromGraphql(payload);
    const delta: Record<string, MediaItem[]> = {};
    for (const [tweetId, items] of Object.entries(media)) {
      const previous = capturedMedia.get(tweetId);
      const merged = previous ? mergeMediaLists(previous, items) : items;
      if (JSON.stringify(previous) === JSON.stringify(merged)) continue;
      capturedMedia.delete(tweetId);
      capturedMedia.set(tweetId, merged);
      if (capturedMedia.size > 500) capturedMedia.delete(capturedMedia.keys().next().value!);
      delta[tweetId] = merged;
    }
    if (Object.keys(delta).length > 0) postMedia(delta);
  } catch {
    // Capturing media must never interfere with X's own page code.
  }
}

/**
 * The isolated content script may start after the first GraphQL response. It
 * announces itself with HOOK_READY, and we replay everything captured so far.
 */
function listenForContentHandshake(): void {
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as { source?: unknown; type?: unknown } | null;
    if (!data || data.source !== CONTENT_SOURCE || data.type !== 'HOOK_READY') return;
    if (capturedMedia.size > 0) postMedia(Object.fromEntries(capturedMedia));
  });
}

function handleJsonText(text: string): void {
  if (!text) return;
  const first = text.trimStart()[0];
  if (first !== '{' && first !== '[') return;
  try {
    publish(JSON.parse(text));
  } catch {
    // Ignore malformed or non-JSON responses.
  }
}

function requestUrl(input: unknown): string {
  if (typeof input === 'string') return input;
  if (typeof URL !== 'undefined' && input instanceof URL) return input.href;
  if (typeof Request !== 'undefined' && input instanceof Request) return input.url;
  return '';
}

function installFetchHook(): void {
  const originalFetch = window.fetch;
  if (typeof originalFetch !== 'function') return;

  window.fetch = function patchedFetch(
    this: unknown,
    ...args: Parameters<typeof fetch>
  ): ReturnType<typeof fetch> {
    const result = originalFetch.apply(this, args);
    try {
      const url = requestUrl(args[0]);
      if (inScope() && isRelevantGraphqlUrl(url)) {
        result
          .then((response) => {
            try {
              if (response && response.ok) {
                void response
                  .clone()
                  .json()
                  .then((payload) => publish(payload))
                  .catch(() => undefined);
              }
            } catch {
              // Ignore opaque or already-consumed responses.
            }
          })
          .catch(() => undefined);
      }
    } catch {
      // Never block the page's request.
    }
    return result;
  } as typeof window.fetch;
}

function installXhrHook(): void {
  const proto = XMLHttpRequest.prototype;
  const originalOpen = proto.open;
  const originalSend = proto.send;
  const urlKey = '__nestmarkRequestUrl';

  proto.open = function patchedOpen(
    this: XMLHttpRequest,
    ...args: unknown[]
  ) {
    try {
      const rawUrl = args[1];
      (this as unknown as Record<string, unknown>)[urlKey] =
        typeof rawUrl === 'string' ? rawUrl : rawUrl instanceof URL ? rawUrl.href : '';
    } catch {
      // Ignore.
    }
    return (originalOpen as (...openArgs: unknown[]) => void).apply(this, args);
  } as typeof proto.open;

  proto.send = function patchedSend(this: XMLHttpRequest, ...args: unknown[]) {
    try {
      const url = (this as unknown as Record<string, unknown>)[urlKey];
      if (typeof url === 'string' && inScope() && isRelevantGraphqlUrl(url)) {
        this.addEventListener('load', () => {
          try {
            if (this.responseType === 'json') publish(this.response);
            else if (this.responseType === '' || this.responseType === 'text') {
              handleJsonText(this.responseText);
            }
          } catch {
            // Ignore unreadable responses.
          }
        });
      }
    } catch {
      // Never block the page's request.
    }
    return (originalSend as (...sendArgs: unknown[]) => void).apply(this, args);
  } as typeof proto.send;
}

function install(): void {
  const flag = window as unknown as Record<string, unknown>;
  if (flag[INSTALL_FLAG]) return;
  flag[INSTALL_FLAG] = true;
  listenForContentHandshake();
  installFetchHook();
  installXhrHook();
}

export default defineContentScript({
  matches: ['https://x.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    install();
  },
});
