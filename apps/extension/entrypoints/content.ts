import { defineContentScript } from 'wxt/utils/define-content-script';
import { browser } from 'wxt/browser';
import type { ArchiveItem, MediaItem } from '@nestmark/core';
import { parseTweetsFromDocument } from '../lib/x-parser';
import { mergeCapturedMedia } from '../lib/x-media';
import type {
  BatchAck,
  ContentEvent,
  MediaCaptureEvent,
  RuntimeMessage,
  SimpleAck,
} from '../lib/messages';

const MAX_SYNC_MS = 30 * 60 * 1000;
const MAX_IDLE_SCROLLS = 6;
const TWEET_SELECTOR = 'article[data-testid="tweet"]';
const CAPTURE_SOURCE = 'nestmark-x-capture';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface ScrollTarget {
  kind: 'element' | 'window';
  element?: HTMLElement;
}

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_idle',
  main() {
    let running = false;
    let stopRequested = false;
    let capturedCount = 0;
    let scrolls = 0;
    let lastTotal: number | null = null;
    const seen = new Set<string>();
    const capturedMedia = new Map<string, MediaItem[]>();

    function handlePageCapture(rawData: unknown): void {
      if (!rawData || typeof rawData !== 'object') return;
      const data = rawData as { source?: unknown; type?: unknown; media?: unknown };
      if (data.source !== CAPTURE_SOURCE || data.type !== 'MEDIA_CAPTURE') return;
      if (!data.media || typeof data.media !== 'object') return;

      const incoming: Record<string, MediaItem[]> = {};
      for (const [tweetId, media] of Object.entries(data.media as Record<string, unknown>)) {
        if (!/^\d+$/.test(tweetId) || !Array.isArray(media)) continue;
        capturedMedia.set(tweetId, media as MediaItem[]);
        incoming[tweetId] = media as MediaItem[];
        if (Object.keys(incoming).length >= 500) break;
      }

      if (Object.keys(incoming).length > 0) {
        const event: MediaCaptureEvent = { type: 'MEDIA_CAPTURE', media: incoming };
        void browser.runtime.sendMessage(event).catch(() => undefined);
      }
    }

    window.addEventListener('message', (event: MessageEvent) => {
      if (event.source !== window) return;
      handlePageCapture(event.data);
    });
    // Ask the MAIN-world hook to replay anything it captured before we started.
    window.postMessage({ source: 'nestmark-x-content', type: 'HOOK_READY' }, '*');

    function isBookmarksPage(): boolean {
      return /^\/i\/bookmarks\/?$/.test(window.location.pathname);
    }

    async function safeSend(event: ContentEvent): Promise<void> {
      try {
        await browser.runtime.sendMessage(event);
      } catch {
        // The background worker may be restarting; the next event will wake it.
      }
    }

    async function emitProgress(message: string): Promise<void> {
      await safeSend({
        type: 'SYNC_PROGRESS',
        captured: capturedCount,
        scrolls,
        message,
      });
    }

    async function waitForFirstTweet(timeoutMs: number): Promise<boolean> {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (stopRequested) return false;
        if (document.querySelector(TWEET_SELECTOR)) return true;
        await sleep(350);
      }
      return Boolean(document.querySelector(TWEET_SELECTOR));
    }

    function captureVisible(): ArchiveItem[] {
      const capturedAt = new Date().toISOString();
      const fresh: ArchiveItem[] = [];
      for (const item of parseTweetsFromDocument(document, capturedAt)) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        const captured = capturedMedia.get(item.id);
        fresh.push(captured ? { ...item, media: mergeCapturedMedia(item.media, captured) } : item);
      }
      capturedCount = seen.size;
      return fresh;
    }

    async function sendBatch(items: ArchiveItem[]): Promise<void> {
      const response = (await browser.runtime.sendMessage({
        type: 'SYNC_BATCH',
        items,
      })) as BatchAck | undefined;
      if (!response || !response.ok) {
        throw new Error(
          response && 'error' in response
            ? response.error
            : 'Could not save the captured bookmarks locally.',
        );
      }
      lastTotal = response.total;
    }

    async function captureAndSend(): Promise<number> {
      const fresh = captureVisible();
      if (fresh.length > 0) await sendBatch(fresh);
      return fresh.length;
    }

    function isScrollable(element: HTMLElement): boolean {
      if (element.scrollHeight <= element.clientHeight + 120) return false;
      const overflowY = window.getComputedStyle(element).overflowY;
      return overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
    }

    /**
     * X has changed its timeline container several times. Search a bounded
     * breadth-first slice of the primary column instead of hard-coding one path.
     */
    function findScrollTarget(): ScrollTarget {
      const primary = document.querySelector<HTMLElement>('[data-testid="primaryColumn"]');
      if (primary) {
        const queue: HTMLElement[] = [primary];
        let visited = 0;
        while (queue.length > 0 && visited < 180) {
          const element = queue.shift();
          if (!element) break;
          visited += 1;
          if (isScrollable(element)) return { kind: 'element', element };
          for (const child of Array.from(element.children)) {
            if (child instanceof HTMLElement) queue.push(child);
          }
        }
      }
      return { kind: 'window' };
    }

    function scrollOnce(target: ScrollTarget): boolean {
      const viewport = window.innerHeight || 800;
      const step = Math.max(420, Math.round(viewport * 0.82));

      if (target.kind === 'element' && target.element) {
        const before = target.element.scrollTop;
        target.element.scrollTop = before + step;
        return target.element.scrollTop > before + 2;
      }

      const before = window.scrollY;
      window.scrollBy(0, step);
      return window.scrollY > before + 2;
    }

    async function runSync(): Promise<void> {
      if (running) return;
      running = true;
      stopRequested = false;
      seen.clear();
      capturedCount = 0;
      scrolls = 0;
      lastTotal = null;
      const startedAt = Date.now();

      try {
        if (!isBookmarksPage()) {
          throw new Error('Open x.com/i/bookmarks in this tab, then click Sync again.');
        }

        await emitProgress('Looking for bookmarks on this page…');
        const ready = await waitForFirstTweet(15_000);
        if (stopRequested) {
          await safeSend({ type: 'SYNC_STOPPED', captured: capturedCount, scrolls });
          return;
        }
        if (!ready) {
          throw new Error(
            'No bookmarks appeared. Make sure you are signed in and the bookmarks list has loaded.',
          );
        }

        await captureAndSend();
        await emitProgress(`Captured ${capturedCount} visible bookmarks…`);

        let idleScrolls = 0;
        let stuckScrolls = 0;

        while (!stopRequested && Date.now() - startedAt < MAX_SYNC_MS) {
          const moved = scrollOnce(findScrollTarget());
          scrolls += 1;
          stuckScrolls = moved ? 0 : stuckScrolls + 1;
          await sleep(moved ? 1050 + Math.round(Math.random() * 450) : 1600);
          if (stopRequested) break;

          const freshCount = await captureAndSend();
          if (freshCount > 0) {
            idleScrolls = 0;
            stuckScrolls = 0;
          } else {
            idleScrolls += 1;
          }

          const libraryNote = lastTotal !== null ? ` · ${lastTotal} in library` : '';
          await emitProgress(
            `Scanning bookmarks… ${capturedCount} captured${libraryNote}`,
          );

          if (stuckScrolls >= 3 && idleScrolls >= 2) break;
          if (idleScrolls >= MAX_IDLE_SCROLLS) break;
        }

        if (stopRequested) {
          await safeSend({ type: 'SYNC_STOPPED', captured: capturedCount, scrolls });
          return;
        }

        const libraryNote = lastTotal !== null ? ` ${lastTotal} total in your local library.` : '';
        await safeSend({
          type: 'SYNC_COMPLETE',
          captured: capturedCount,
          scrolls,
          message: `Synced ${capturedCount} bookmarks from this run.${libraryNote}`,
        });
      } catch (error) {
        await safeSend({
          type: 'SYNC_ERROR',
          error: errorMessage(error),
          captured: capturedCount,
          scrolls,
        });
      } finally {
        running = false;
        stopRequested = false;
      }
    }

    browser.runtime.onMessage.addListener((rawMessage, _sender, sendResponse) => {
      const message = rawMessage as RuntimeMessage | undefined;
      if (!message || typeof message.type !== 'string') return false;

      if (message.type === 'CONTENT_START_SYNC') {
        if (running) {
          sendResponse({ ok: false, error: 'A sync is already running in this tab.' } satisfies SimpleAck);
          return false;
        }
        void runSync();
        sendResponse({ ok: true } satisfies SimpleAck);
        return false;
      }

      if (message.type === 'CONTENT_STOP_SYNC') {
        stopRequested = true;
        sendResponse({ ok: true } satisfies SimpleAck);
        return false;
      }

      return false;
    });
  },
});
