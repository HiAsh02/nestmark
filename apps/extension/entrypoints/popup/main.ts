import { browser } from 'wxt/browser';
import {
  createArchive,
  toJson,
  type ArchiveItem,
  type SyncProgress,
  type SyncStatus,
} from '@nestmark/core';
import { getAllItems, getMeta } from '../../lib/db';
import type {
  SimpleAck,
  StartSyncResponse,
  StatusResponse,
  StopSyncResponse,
} from '../../lib/messages';

const DEFAULT_WEB_APP_URL = 'https://hiash02.github.io/nestmark/app';
const GENERATOR = 'nestmark-extension/0.1.0';
const POLL_MS = 650;

const STATUS_LABEL: Record<SyncStatus, string> = {
  idle: 'Idle',
  running: 'Syncing',
  stopping: 'Stopping',
  complete: 'Done',
  stopped: 'Stopped',
  error: 'Error',
};

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Popup is missing #${id}`);
  return element as T;
}

const ui = {
  heroCard: byId<HTMLElement>('heroCard'),
  libraryCount: byId<HTMLElement>('libraryCount'),
  statusPill: byId<HTMLElement>('statusPill'),
  statusText: byId<HTMLElement>('statusText'),
  message: byId<HTMLElement>('message'),
  progressWrap: byId<HTMLElement>('progressWrap'),
  progressMeta: byId<HTMLElement>('progressMeta'),
  syncButton: byId<HTMLButtonElement>('syncButton'),
  syncLabel: byId<HTMLElement>('syncLabel'),
  exportButton: byId<HTMLButtonElement>('exportButton'),
  openWorkspace: byId<HTMLButtonElement>('openWorkspace'),
  openMedia: byId<HTMLButtonElement>('openMedia'),
  clearButton: byId<HTMLButtonElement>('clearButton'),
  clearLabel: byId<HTMLElement>('clearLabel'),
  webAppInput: byId<HTMLInputElement>('webAppUrl'),
  toast: byId<HTMLElement>('toast'),
};

const numberFormat = new Intl.NumberFormat('en-US');

let currentStatus: SyncProgress | null = null;
let webAppUrl = DEFAULT_WEB_APP_URL;
let busy = false;
let clearArmed = false;
let clearTimer: number | undefined;
let toastTimer: number | undefined;
let pollTimer: number | undefined;

function formatNumber(value: number): string {
  return numberFormat.format(value);
}

function showToast(message: string): void {
  ui.toast.textContent = message;
  ui.toast.classList.add('is-visible');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ui.toast.classList.remove('is-visible'), 3800);
}

function normalizeWebAppUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_WEB_APP_URL;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function request<T>(message: unknown): Promise<T | null> {
  try {
    return (await browser.runtime.sendMessage(message)) as T;
  } catch (error) {
    console.error('[nestmark] runtime message failed', error);
    return null;
  }
}

function disarmClear(): void {
  clearArmed = false;
  if (clearTimer !== undefined) {
    window.clearTimeout(clearTimer);
    clearTimer = undefined;
  }
  ui.clearLabel.textContent = 'Clear local library';
  ui.clearButton.dataset.armed = 'false';
}

function render(status: SyncProgress | null): void {
  const value = status ?? {
    status: 'idle' as const,
    captured: 0,
    scrolls: 0,
    message: 'Ready to archive.',
    archivedTotal: 0,
  };
  const total = value.archivedTotal ?? 0;
  const active = value.status === 'running' || value.status === 'stopping';

  ui.libraryCount.textContent = formatNumber(total);
  ui.statusPill.dataset.status = value.status;
  ui.statusText.textContent = STATUS_LABEL[value.status] ?? value.status;
  ui.heroCard.dataset.status = value.status;
  ui.message.textContent = value.message || 'Ready to archive.';

  ui.progressWrap.hidden = !active;
  const showMeta = value.scrolls > 0 || (active && value.captured > 0);
  ui.progressMeta.hidden = !showMeta;
  if (showMeta) {
    ui.progressMeta.textContent = `${formatNumber(value.captured)} captured · ${formatNumber(value.scrolls)} scrolls`;
  }

  ui.syncButton.dataset.mode = active ? 'stop' : 'sync';
  ui.syncLabel.textContent =
    value.status === 'stopping'
      ? 'Stopping…'
      : active
        ? 'Stop sync'
        : 'Sync X bookmarks';
  ui.syncButton.disabled = busy || value.status === 'stopping';

  const empty = total <= 0;
  ui.exportButton.disabled = busy || empty;
  ui.clearButton.disabled = busy || active;
  if (active && clearArmed) disarmClear();
  if (!clearArmed) {
    ui.clearLabel.textContent = 'Clear local library';
    ui.clearButton.dataset.armed = 'false';
  }
}

async function refreshStatus(): Promise<void> {
  const response = await request<StatusResponse | { ok: false; error: string }>({
    type: 'SYNC_STATUS',
  });
  if (response && 'status' in response) {
    currentStatus = response;
    render(response);
  }
}

async function loadSettings(): Promise<void> {
  try {
    const stored = await browser.storage.local.get('webAppUrl');
    const value = stored.webAppUrl;
    webAppUrl =
      typeof value === 'string' && normalizeWebAppUrl(value)
        ? normalizeWebAppUrl(value) ?? DEFAULT_WEB_APP_URL
        : DEFAULT_WEB_APP_URL;
  } catch {
    webAppUrl = DEFAULT_WEB_APP_URL;
  }
  ui.webAppInput.value = webAppUrl;
}

async function handleSyncClick(): Promise<void> {
  if (busy) return;
  const active =
    currentStatus?.status === 'running' || currentStatus?.status === 'stopping';

  busy = true;
  render(currentStatus);

  try {
    if (active) {
      const response = await request<StopSyncResponse>({ type: 'SYNC_STOP' });
      if (!response?.ok) showToast(response?.error ?? 'Could not stop sync.');
    } else {
      const response = await request<StartSyncResponse>({ type: 'SYNC_START' });
      if (response && !response.ok) showToast(response.error);
    }
  } finally {
    busy = false;
    await refreshStatus();
  }
}

function fileStamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

async function handleExport(): Promise<void> {
  if (busy) return;
  busy = true;
  render(currentStatus);
  try {
    const items: ArchiveItem[] = await getAllItems();
    if (items.length === 0) {
      showToast('Nothing to export yet.');
      return;
    }
    const lastSync = await getMeta<{ at: string; captured: number; scrolls: number }>('lastSync');
    const archive = createArchive(items, {
      source: 'extension',
      generator: GENERATOR,
      ...(lastSync ? { meta: { syncedAt: lastSync.at } } : {}),
    });
    const blob = new Blob([toJson(archive)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `nestmark-archive-${fileStamp()}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    showToast(`Exported ${formatNumber(items.length)} bookmarks.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Export failed.');
  } finally {
    busy = false;
    render(currentStatus);
  }
}

async function handleClearClick(): Promise<void> {
  if (busy || currentStatus?.status === 'running' || currentStatus?.status === 'stopping') return;

  if (!clearArmed) {
    clearArmed = true;
    ui.clearButton.dataset.armed = 'true';
    ui.clearLabel.textContent = 'Click again to clear extension data';
    clearTimer = window.setTimeout(() => disarmClear(), 4500);
    return;
  }

  disarmClear();
  busy = true;
  render(currentStatus);
  try {
    const response = await request<SimpleAck>({ type: 'CLEAR_LIBRARY' });
    if (!response?.ok) throw new Error(response?.error ?? 'Could not clear the library.');
    showToast('Extension library and media cache cleared.');
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Could not clear the library.');
  } finally {
    busy = false;
    await refreshStatus();
  }
}

async function handleOpenWorkspace(): Promise<void> {
  try {
    await browser.tabs.create({ url: webAppUrl });
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Could not open the workspace.');
  }
}

async function handleOpenMedia(): Promise<void> {
  try {
    await browser.tabs.create({ url: browser.runtime.getURL('/media.html') });
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Could not open the media library.');
  }
}

function handleWebAppUrlChange(): void {
  const next = normalizeWebAppUrl(ui.webAppInput.value);
  if (!next) {
    showToast('Enter a valid http:// or https:// URL.');
    ui.webAppInput.value = webAppUrl;
    return;
  }
  webAppUrl = next;
  ui.webAppInput.value = next;
  void browser.storage.local.set({ webAppUrl: next });
  showToast('Workspace URL saved.');
}

function bindEvents(): void {
  ui.syncButton.addEventListener('click', () => void handleSyncClick());
  ui.exportButton.addEventListener('click', () => void handleExport());
  ui.clearButton.addEventListener('click', () => void handleClearClick());
  ui.openWorkspace.addEventListener('click', () => void handleOpenWorkspace());
  ui.openMedia.addEventListener('click', () => void handleOpenMedia());
  ui.webAppInput.addEventListener('change', handleWebAppUrlChange);
  window.addEventListener('pagehide', () => {
    if (pollTimer !== undefined) window.clearInterval(pollTimer);
  });
}

async function init(): Promise<void> {
  bindEvents();
  render(null);
  await loadSettings();
  await refreshStatus();
  pollTimer = window.setInterval(() => void refreshStatus(), POLL_MS);
}

void init();
