import { defineContentScript } from 'wxt/utils/define-content-script';
import { browser } from 'wxt/browser';
import type { ArchiveItem, MediaItem } from '@nestmark/core';
import { parseTweetsFromDocument } from '../lib/x-parser';
import { historyBookmarksSelected, isBookmarksPath, isHistoryPath, isMediaPage } from '../lib/x-routes';
import { mergeCapturedMedia } from '../lib/x-media';
import type {
  BatchAck,
  SyncPayload,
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
    let runId = '';
    const seen = new Map<string, { textLength: number; media: string }>();
    const capturedMedia = new Map<string, MediaItem[]>();

    function handlePageCapture(rawData: unknown): void {
      if (!isMediaPage(window.location.pathname)) return;
      if (!rawData || typeof rawData !== 'object') return;
      const data = rawData as { source?: unknown; type?: unknown; media?: unknown };
      if (data.source !== CAPTURE_SOURCE || data.type !== 'MEDIA_CAPTURE') return;
      if (!data.media || typeof data.media !== 'object') return;

      const incoming: Record<string, MediaItem[]> = {};
      const entries = Object.entries(data.media as Record<string, unknown>);
      for (const [tweetId, media] of entries.slice(0, 500)) {
        if (!/^\d+$/.test(tweetId) || !Array.isArray(media)) continue;
        const merged = mergeCapturedMedia(capturedMedia.get(tweetId) ?? [], media as MediaItem[]);
        capturedMedia.delete(tweetId);
        capturedMedia.set(tweetId, merged);
        if (capturedMedia.size > 500) capturedMedia.delete(capturedMedia.keys().next().value!);
        incoming[tweetId] = merged;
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

    function checkPage(): void {
      const path = window.location.pathname;
      if (!isBookmarksPath(path) || (isHistoryPath(path) && !historyBookmarksSelected(document))) {
        throw new Error('Select Bookmarks in X and retry. Saved items were kept.');
      }
    }

    async function safeSend(event: SyncPayload): Promise<void> {
      try {
        await browser.runtime.sendMessage({ ...event, runId });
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
        checkPage();
        if (document.querySelector(TWEET_SELECTOR)) return true;
        await sleep(350);
      }
      return Boolean(document.querySelector(TWEET_SELECTOR));
    }

    function captureVisible(): ArchiveItem[] {
      checkPage();
      const fresh: ArchiveItem[] = [];
      const requireBookmark = isHistoryPath(window.location.pathname);
      for (const item of parseTweetsFromDocument(document, undefined, { requireBookmark })) {
        const media = mergeCapturedMedia(item.media, capturedMedia.get(item.id));
        const prior = seen.get(item.id);
        if (prior && prior.textLength >= item.text.length && prior.media === JSON.stringify(media)) {
          continue;
        }
        // A virtualized row might render less text while a new attachment loads.
        // An empty incoming text retains the saved body during the merge.
        const text = prior && prior.textLength > item.text.length ? '' : item.text;
        fresh.push({ ...item, media, text });
      }
      return fresh;
    }

    async function sendBatch(items: ArchiveItem[]): Promise<void> {
      checkPage();
      const response = (await browser.runtime.sendMessage({
        type: 'SYNC_BATCH',
        runId,
        items,
      })) as BatchAck | undefined;
      if (!response || !response.ok) {
        throw new Error(
          response && 'error' in response
            ? response.error
            : 'Could not save the captured bookmarks locally.',
        );
      }
      for (const item of items) {
        seen.set(item.id, {
          textLength: Math.max(item.text.length, seen.get(item.id)?.textLength ?? 0),
          media: JSON.stringify(item.media),
        });
      }
      capturedCount = seen.size;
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
        checkPage();

        const target = findScrollTarget();
        if (target.element?.scrollTop || window.scrollY) {
          if (target.element) target.element.scrollTop = 0;
          window.scrollTo(0, 0);
          await sleep(600);
          checkPage();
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
          checkPage();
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

        checkPage();
        if (!capturedCount) throw new Error('Post elements were found, but none could be parsed. Check the page and retry.');
        if (Date.now() - startedAt >= MAX_SYNC_MS) throw new Error('Scan timed out. Only a partial archive was saved.');
        const libraryNote = lastTotal !== null ? ` ${lastTotal} total in your local library.` : '';
        await safeSend({
          type: 'SYNC_COMPLETE',
          captured: capturedCount,
          scrolls,
          message: `No new rows appeared. Scanned ${capturedCount} bookmarks. Full coverage is unverified.${libraryNote}`,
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
        runId = message.runId;
        void runSync();
        sendResponse({ ok: true } satisfies SimpleAck);
        return false;
      }

      if (message.type === 'CONTENT_STOP_SYNC' && message.runId === runId) {
        stopRequested = true;
        sendResponse({ ok: true } satisfies SimpleAck);
        return false;
      }

      return false;
    });
  },
});
