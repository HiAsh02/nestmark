import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import {
  mergeMediaLists,
  normalizeMediaItems,
  type MediaItem,
  type SyncProgress,
} from '@nestmark/core';
import {
  countItems,
  getCachedMedia,
  getItem,
  getMeta,
  clearItems,
  finishSync,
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
  let runId = '';
  let added = 0;
  let updated = 0;
  let activeTabId: number | null = null;
  let lastHeartbeat = 0;

  async function hydrateFromDb(): Promise<void> {
    try {
      progress.archivedTotal = await countItems();
      const lastSync = await getMeta<{ at: string; captured: number; added?: number }>('lastSync');
      if (progress.status === 'idle' && lastSync) {
        const when = new Date(lastSync.at).toLocaleString();
        progress.message = `Last sync: ${lastSync.captured} scanned${lastSync.added == null ? '' : ` · ${lastSync.added} new`} · ${when}`;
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
    const bookmarkTabs = tabs.filter(tab =>
      tab.url && /^https:\/\/x\.com\/i\/bookmarks\/?(?:[?#]|$)/.test(tab.url),
    );
    const tab = bookmarkTabs.find(tab => tab.active) ?? bookmarkTabs[0];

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
      runId = crypto.randomUUID();
      added = updated = 0;
      await setMeta('activeRun', runId);
      await setMeta('lastAttempt', { status: 'running', at: progress.startedAt });
      await sendToTabWithRetry(tab.id, { type: 'CONTENT_START_SYNC', runId });
      return { ok: true, tabId: tab.id };
    } catch (error) {
      const message =
        error instanceof TabSyncError
          ? error.message
          : 'Could not reach the X bookmarks tab. Reload x.com/i/bookmarks, then try again.';
      await finishRun('error', 0, 0, message);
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
        await browser.tabs.sendMessage(activeTabId, { type: 'CONTENT_STOP_SYNC', runId });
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
      await finishRun('error', progress.captured, progress.scrolls, message);
    }
    return { ...progress };
  }

  async function handleBatch(
    items: Extract<ContentEvent, { type: 'SYNC_BATCH' }>['items'],
  ): Promise<BatchAck> {
    lastHeartbeat = Date.now();
    try {
      const result = await upsertItems(items, runId);
      added += result.added;
      updated += result.updated;
      progress.archivedTotal = result.total;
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
    if (progress.status === 'stopping') {
      status = 'stopped';
      message = 'Scan stopped. Saved items were kept.';
    }
    if (status === 'complete' && captured === 0) {
      status = 'error';
      message = 'No readable bookmarks were saved.';
    }
    if (status === 'complete') message += ` ${added} new · ${updated} updates.`;
    try {
      const valid = await finishSync(runId, status, {
        at: finishedAt, captured, added, updated, scrolls, message,
      });
      if (!valid && status === 'complete') {
        status = 'error';
        message = 'The library was cleared or the sync expired.';
      }
    } catch (error) {
      status = 'error';
      message = errorMessage(error);
    }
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
    runId = '';
    return { ok: true };
  }

  async function handleContentEvent(
    message: ContentEvent,
    senderTabId: number | undefined,
  ): Promise<AnyResponse> {
    if (activeTabId === null || senderTabId !== activeTabId || message.runId !== runId) {
      return { ok: false, error: 'Ignored a message from an inactive sync.' };
    }
    if (progress.status === 'stopping' && (message.type === 'SYNC_BATCH' || message.type === 'SYNC_PROGRESS')) {
      return { ok: false, error: 'Sync is stopping.' };
    }
    switch (message.type) {
      case 'SYNC_BATCH':
        return handleBatch(message.items);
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
    const tweetIds: string[] = [];

    for (const [tweetId, rawMedia] of Object.entries(message.media).slice(0, 500)) {
      if (!/^\d+$/.test(tweetId)) continue;
      const media = normalizeMediaItems(rawMedia);
      if (media.length === 0) continue;
      if (await updateItemMedia(tweetId, media)) tweetIds.push(tweetId);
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

  async function resolveMediaForTweet(tweetId: string, types: MediaDownloadType[]): Promise<MediaItem[]> {
    const [item, cached] = await Promise.all([getItem(tweetId), getCachedMedia(tweetId)]);
    if (!item) throw new Error('This bookmark is no longer in the library.');
    const local = mergeMediaLists(item.media, cached?.media ?? []);
    const selected = selectDownloadableMedia(local, types);
    const hasAllTypes = types.every(type => selected.some(entry => entry.media.type === type));
    const matching = local.filter(item => types.some(type => type === item.type));
    if (hasAllTypes && selected.length === matching.length) return local;

    try {
      const media = await fetchSyndicationMedia(tweetId);
      const updated = await updateItemMedia(tweetId, media, 'syndication');
      return updated ? mergeMediaLists(local, updated.media) : [];
    } catch (error) {
      if (selected.length) return local;
      throw error;
    }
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
      media = await resolveMediaForTweet(tweetId, types);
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

    const warnings: string[] = [];
    for (const type of types) {
      if (!selected.some(entry => entry.media.type === type)) warnings.push(`No ${type} link available`);
    }
    for (let index = 0; index < selected.length; index += 1) {
      const entry = selected[index];
      if (!entry) continue;
      const filename = buildMediaFilename(handle, tweetId, entry.media, index, selected.length);
      try {
        const downloadId = await startDownload(entry.url, filename);
        files.push({ filename, type: entry.media.type, downloadId });
      } catch (error) {
        warnings.push(`${filename}: ${errorMessage(error)}`);
      }
    }
    if (!files.length) return { ok: false, tweetId, error: warnings.join(' · ') };
    return { ok: true, tweetId, files, warnings };
  }

  async function handleMessage(
    message: RuntimeMessage,
    senderTabId: number | undefined,
  ): Promise<AnyResponse> {
    switch (message.type) {
      case 'CLEAR_LIBRARY':
        if (activeTabId !== null) return { ok: false, error: 'Stop syncing before clearing the library.' };
        await clearItems();
        progress = { status: 'idle', message: 'Ready to archive.', captured: 0, scrolls: 0, archivedTotal: 0 };
        return { ok: true };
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

  // Serialize state transitions, including starts from two open popups. Downloads
  // and passive enrichment do not hold up Stop or Clear during a network request.
  let pending = Promise.resolve();
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = pending.then(task);
    pending = result.then(() => undefined, () => undefined);
    return result;
  }

  browser.runtime.onMessage.addListener((rawMessage, sender, sendResponse) => {
    const message = rawMessage as RuntimeMessage | undefined;
    if (!message || typeof message.type !== 'string') return false;
    if (message.type.startsWith('CONTENT_')) return false;

    const task = () => handleMessage(message, sender.tab?.id);
    const result = message.type.startsWith('MEDIA_') ? task() : enqueue(task);
    result.then((response) => sendResponse(response))
      .catch((error) => sendResponse({ ok: false, error: errorMessage(error) }));
    return true;
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void enqueue(async () => {
      if (tabId !== activeTabId) return;
      await finishRun('error', progress.captured, progress.scrolls, 'The X tab was closed before sync finished.');
    });
  });

  browser.runtime.onInstalled.addListener(() => {
    void hydrateFromDb();
  });

  void hydrateFromDb();
});
