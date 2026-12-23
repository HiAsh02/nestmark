import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import type { SyncProgress } from '@nestmark/core';
import { countItems, getMeta, setMeta, upsertItems } from '../lib/db';
import type {
  BatchAck,
  ContentEvent,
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
  | SimpleAck;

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
