import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import {
  normalizeMediaItems,
  type MediaItem,
  type SyncProgress,
} from '@nestmark/core';
import {
  countItems,
  getCachedMedia,
  getItem,
  getMeta,
  putCachedMedia,
  setMeta,
  updateItemMedia,
  upsertItems,
} from '../lib/db';
import {
  buildMediaFilename,
  fetchSyndicationMedia,
  selectDownloadableMedia,
} from '../lib/x-media';
import type {
  BatchAck,
  ContentEvent,
  MediaCacheUpdatedEvent,
  MediaCaptureAck,
  MediaCaptureEvent,
  MediaDownloadFile,
  MediaDownloadRequest,
  MediaDownloadResponse,
  MediaDownloadType,
  RuntimeMessage,
  SimpleAck,
  StartSyncResponse,
  StatusResponse,
  StopSyncResponse,
} from '../lib/messages';

const BOOKMARKS_URL = 'https://x.com/i/bookmarks';
const X_TABS_PATTERN = 'https://x.com/*';
const HEARTBEAT_TIMEOUT_MS = 45_000;

type AnyResponse =
  | StartSyncResponse
  | StopSyncResponse
  | StatusResponse
  | BatchAck
  | SimpleAck
  | MediaCaptureAck
  | MediaDownloadResponse;

function startDownload(url: string, filename: string): Promise<number> {
  return new Promise((resolve, reject) => {
    try {
      browser.downloads.download(
        {
          url,
          filename,
          conflictAction: 'uniquify',
          saveAs: false,
        },
        (downloadId) => {
          const lastError = browser.runtime.lastError;
          if (lastError) {
            reject(new Error(lastError.message ?? 'Download failed.'));
          } else if (typeof downloadId !== 'number') {
            reject(new Error('The browser did not start the download.'));
          } else {
            resolve(downloadId);
          }
        },
      );
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class TabSyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TabSyncError';
  }
}

export default defineBackground(() => {
  let progress: SyncProgress = {
    status: 'idle',
    captured: 0,
    scrolls: 0,
    message: 'Ready to archive.',
  };
  let activeTabId: number | null = null;
  let lastHeartbeat = 0;

  async function hydrateFromDb(): Promise<void> {
    try {
      progress.archivedTotal = await countItems();
      const lastSync = await getMeta<{ at: string; captured: number }>('lastSync');
      if (progress.status === 'idle' && lastSync) {
        const when = new Date(lastSync.at).toLocaleString();
        progress.message = `Last sync: ${lastSync.captured} new bookmarks · ${when}`;
      }
    } catch (error) {
      console.error('[nestmark] could not read local library', error);
    }
  }

  async function sendToTabWithRetry(tabId: number, message: unknown): Promise<void> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        const response = (await browser.tabs.sendMessage(tabId, message)) as SimpleAck | undefined;
        if (response && response.ok === false) {
          throw new TabSyncError(response.error ?? 'The X tab rejected the sync request.');
        }
        return;
      } catch (error) {
        if (error instanceof TabSyncError) throw error;
        lastError = error;
        await sleep(350);
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Could not reach the X tab.');
  }

  async function handleStart(): Promise<StartSyncResponse> {
    if (progress.status === 'running' || progress.status === 'stopping') {
      return { ok: false, error: 'A sync is already running.' };
    }

    const tabs = await browser.tabs.query({ url: X_TABS_PATTERN });
    const tab =
      tabs.find((candidate) => candidate.active && candidate.url?.includes('/i/bookmarks')) ??
      tabs.find((candidate) => candidate.url?.includes('/i/bookmarks'));

    if (!tab) {
      await browser.tabs.create({ url: BOOKMARKS_URL, active: true });
      progress = {
        status: 'idle',
        captured: 0,
        scrolls: 0,
        message: 'Opened x.com/i/bookmarks. Wait for it to load, then click Sync again.',
        archivedTotal: progress.archivedTotal,
      };
      return {
        ok: false,
        opened: true,
        error: 'Opened x.com/i/bookmarks. Wait for it to load, then click Sync again.',
      };
    }

    if (tab.id === undefined) {
      return { ok: false, error: 'Could not access the X tab.' };
    }

    activeTabId = tab.id;
    lastHeartbeat = Date.now();
    progress = {
      status: 'running',
      captured: 0,
      scrolls: 0,
      message: 'Starting sync…',
      startedAt: new Date().toISOString(),
      tabId: tab.id,
      archivedTotal: progress.archivedTotal,
    };

    try {
      await sendToTabWithRetry(tab.id, { type: 'CONTENT_START_SYNC' });
      return { ok: true, tabId: tab.id };
    } catch (error) {
      const message =
        error instanceof TabSyncError
          ? error.message
          : 'Could not reach the X bookmarks tab. Reload x.com/i/bookmarks, then try again.';
      progress = {
        ...progress,
        status: 'error',
        message,
        error: message,
        finishedAt: new Date().toISOString(),
      };
      activeTabId = null;
      return { ok: false, error: message };
    }
  }

  async function handleStop(): Promise<StopSyncResponse> {
    if (progress.status !== 'running' && progress.status !== 'stopping') {
      return { ok: false, error: 'No sync is running.' };
    }
    progress = { ...progress, status: 'stopping', message: 'Stopping after the current step…' };
    if (activeTabId !== null) {
      try {
        await browser.tabs.sendMessage(activeTabId, { type: 'CONTENT_STOP_SYNC' });
      } catch {
        // The tab may already be gone; tabs.onRemoved normally handles this.
      }
    }
    return { ok: true };
  }

  async function handleStatus(): Promise<StatusResponse> {
    try {
      progress.archivedTotal = await countItems();
    } catch {
      // Keep the last known total if IndexedDB is temporarily unavailable.
    }
    if (
      (progress.status === 'running' || progress.status === 'stopping') &&
      lastHeartbeat > 0 &&
      Date.now() - lastHeartbeat > HEARTBEAT_TIMEOUT_MS
    ) {
      const message = 'The X tab stopped responding. Reload x.com/i/bookmarks and try again.';
      progress = {
        ...progress,
        status: 'error',
        error: message,
        message,
        finishedAt: new Date().toISOString(),
      };
      activeTabId = null;
    }
    return { ...progress };
  }

  async function handleBatch(
    items: Extract<ContentEvent, { type: 'SYNC_BATCH' }>['items'],
    senderTabId: number | undefined,
  ): Promise<BatchAck> {
    if (activeTabId !== null && senderTabId !== activeTabId) {
      return { ok: false, error: 'Ignored a batch from an unexpected tab.' };
    }
    if (activeTabId === null && senderTabId !== undefined) {
      activeTabId = senderTabId;
    }
    lastHeartbeat = Date.now();
    try {
      const result = await upsertItems(items);
      progress = {
        ...progress,
        archivedTotal: result.total,
        tabId: senderTabId ?? progress.tabId,
        status: progress.status === 'idle' ? 'running' : progress.status,
      };
      return { ok: true, total: result.total };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  }

  async function handleProgress(
    message: Extract<ContentEvent, { type: 'SYNC_PROGRESS' }>,
  ): Promise<SimpleAck> {
    lastHeartbeat = Date.now();
    progress = {
      ...progress,
      status: progress.status === 'idle' ? 'running' : progress.status,
      captured: Math.max(progress.captured, message.captured),
      scrolls: Math.max(progress.scrolls, message.scrolls),
      message: message.message,
    };
    return { ok: true };
  }

  async function finishRun(
    status: 'complete' | 'stopped' | 'error',
    captured: number,
    scrolls: number,
    message: string,
  ): Promise<SimpleAck> {
    const finishedAt = new Date().toISOString();
    let total = progress.archivedTotal;
    try {
      total = await countItems();
    } catch {
      // Keep the last known total.
    }
    progress = {
      ...progress,
      status,
      captured: Math.max(progress.captured, captured),
      scrolls: Math.max(progress.scrolls, scrolls),
      message,
      finishedAt,
      archivedTotal: total,
      ...(status === 'error' ? { error: message } : {}),
    };
    activeTabId = null;
    lastHeartbeat = 0;
    if (status !== 'error' || captured > 0) {
      try {
        await setMeta('lastSync', { at: finishedAt, captured, scrolls });
      } catch {
        // Sync metadata is a convenience; never fail the run over it.
      }
    }
    return { ok: true };
  }

  async function handleContentEvent(
    message: ContentEvent,
    senderTabId: number | undefined,
  ): Promise<AnyResponse> {
    switch (message.type) {
      case 'SYNC_BATCH':
        return handleBatch(message.items, senderTabId);
      case 'SYNC_PROGRESS':
        return handleProgress(message);
      case 'SYNC_COMPLETE':
        return finishRun(
          'complete',
          message.captured,
          message.scrolls,
          message.message ?? `Synced ${message.captured} bookmarks.`,
        );
      case 'SYNC_STOPPED':
        return finishRun(
          'stopped',
          message.captured,
          message.scrolls,
          `Stopped. ${message.captured} bookmarks captured this run.`,
        );
      case 'SYNC_ERROR':
        return finishRun('error', message.captured, message.scrolls, message.error);
      default:
        return { ok: false, error: 'Unknown content event.' };
    }
  }

  async function handleMediaCapture(message: MediaCaptureEvent): Promise<MediaCaptureAck> {
    if (!message.media || typeof message.media !== 'object') {
      return { ok: false, error: 'Invalid media capture payload.' };
    }
    const capturedAt = new Date().toISOString();
    const tweetIds: string[] = [];

    for (const [tweetId, rawMedia] of Object.entries(message.media)) {
      if (!/^\d+$/.test(tweetId)) continue;
      const media = normalizeMediaItems(rawMedia);
      if (media.length === 0) continue;
      await putCachedMedia({ tweetId, media, capturedAt, source: 'graphql' });
      await updateItemMedia(tweetId, media);
      tweetIds.push(tweetId);
      if (tweetIds.length >= 500) break;
    }

    if (tweetIds.length > 0) {
      const update: MediaCacheUpdatedEvent = {
        type: 'MEDIA_CACHE_UPDATED',
        tweetIds,
      };
      void browser.runtime.sendMessage(update).catch(() => undefined);
    }
    return { ok: true, captured: tweetIds.length };
  }

  async function resolveMediaForTweet(tweetId: string): Promise<MediaItem[]> {
    const cached = await getCachedMedia(tweetId);
    if (cached && selectDownloadableMedia(cached.media, ['image', 'video', 'gif']).length > 0) {
      return cached.media;
    }

    const media = await fetchSyndicationMedia(tweetId);
    const capturedAt = new Date().toISOString();
    await putCachedMedia({ tweetId, media, capturedAt, source: 'syndication' });
    await updateItemMedia(tweetId, media);
    return media;
  }

  async function handleMediaDownload(request: MediaDownloadRequest): Promise<MediaDownloadResponse> {
    const tweetId = String(request.tweetId ?? '');
    if (!/^\d+$/.test(tweetId)) {
      return { ok: false, tweetId, error: 'Invalid post id.' };
    }
    const allowedTypes: MediaDownloadType[] = ['image', 'video', 'gif'];
    const types = Array.isArray(request.types)
      ? request.types.filter((type): type is MediaDownloadType => allowedTypes.includes(type))
      : [];
    if (types.length === 0) {
      return { ok: false, tweetId, error: 'Choose at least one media type to download.' };
    }

    let media: MediaItem[];
    try {
      media = await resolveMediaForTweet(tweetId);
    } catch (error) {
      const reason = errorMessage(error);
      return {
        ok: false,
        tweetId,
        needsCapture: true,
        error: `${reason} Open this post on X once in this browser so Nestmark can capture its media, then try again.`,
      };
    }

    const selected = selectDownloadableMedia(media, types);
    if (selected.length === 0) {
      return {
        ok: false,
        tweetId,
        needsCapture: true,
        error:
          'No downloadable media of that type was found. Open the post on X once so Nestmark can capture it, then try again.',
      };
    }

    const item = await getItem(tweetId);
    const handle = item?.author.handle ?? request.handle ?? 'x';
    const files: MediaDownloadFile[] = [];

    try {
      for (let index = 0; index < selected.length; index += 1) {
        const entry = selected[index];
        if (!entry) continue;
        const filename = buildMediaFilename(handle, tweetId, entry.media, index, selected.length);
        const downloadId = await startDownload(entry.url, filename);
        files.push({ filename, type: entry.media.type, downloadId });
      }
      return { ok: true, tweetId, files };
    } catch (error) {
      return {
        ok: false,
        tweetId,
        error: `Could not start the download: ${errorMessage(error)}`,
      };
    }
  }

  async function handleMessage(
    message: RuntimeMessage,
    senderTabId: number | undefined,
  ): Promise<AnyResponse> {
    switch (message.type) {
      case 'SYNC_START':
        return handleStart();
      case 'SYNC_STOP':
        return handleStop();
      case 'SYNC_STATUS':
        return handleStatus();
      case 'SYNC_BATCH':
      case 'SYNC_PROGRESS':
      case 'SYNC_COMPLETE':
      case 'SYNC_STOPPED':
      case 'SYNC_ERROR':
        return handleContentEvent(message, senderTabId);
      case 'MEDIA_CAPTURE':
        return handleMediaCapture(message);
      case 'MEDIA_DOWNLOAD':
        return handleMediaDownload(message);
      case 'MEDIA_CACHE_UPDATED':
        return { ok: true };
      default:
        return { ok: false, error: 'Unknown message.' };
    }
  }

  browser.runtime.onMessage.addListener((rawMessage, sender, sendResponse) => {
    const message = rawMessage as RuntimeMessage | undefined;
    if (!message || typeof message.type !== 'string') return false;
    if (message.type.startsWith('CONTENT_')) return false;

    handleMessage(message, sender.tab?.id)
      .then((response) => sendResponse(response))
      .catch((error) => sendResponse({ ok: false, error: errorMessage(error) }));
    return true;
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    if (tabId !== activeTabId) return;
    if (progress.status !== 'running' && progress.status !== 'stopping') return;
    const message = 'The X tab was closed before sync finished.';
    progress = {
      ...progress,
      status: 'error',
      error: message,
      message,
      finishedAt: new Date().toISOString(),
    };
    activeTabId = null;
    lastHeartbeat = 0;
  });

  browser.runtime.onInstalled.addListener(() => {
    void hydrateFromDb();
  });

  void hydrateFromDb();
});
