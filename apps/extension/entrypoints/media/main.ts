import { browser } from 'wxt/browser';
import {
  bestMediaDownloadUrl,
  type ArchiveItem,
  type MediaItem,
} from '@nestmark/core';
import { getAllItems } from '../../lib/db';
import type {
  MediaCacheUpdatedEvent,
  MediaDownloadFile,
  MediaDownloadRequest,
  MediaDownloadResponse,
  MediaDownloadType,
  RuntimeMessage,
} from '../../lib/messages';

type Filter = 'all' | 'motion' | 'image';
type RowState = 'idle' | 'queued' | 'working' | 'done' | 'error';

interface MediaRow {
  item: ArchiveItem;
  visual: MediaItem[];
  hasMotion: boolean;
  hasImage: boolean;
}

interface RowStatus {
  state: RowState;
  message?: string;
  needsCapture?: boolean;
  files?: MediaDownloadFile[];
}

interface QueueTask {
  tweetId: string;
  handle: string;
  types: MediaDownloadType[];
}

interface RowRefs {
  root: HTMLElement;
  checkbox: HTMLInputElement;
  button: HTMLButtonElement;
  status: HTMLElement;
  openLink: HTMLAnchorElement;
}

const PAGE_SIZE = 60;
const DEFAULT_WEB_APP_URL = 'https://hiash02.github.io/nestmark/app';
const ALL_VISUAL_TYPES: MediaDownloadType[] = ['video', 'gif', 'image'];

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Media page is missing #${id}`);
  return element as T;
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

const ui = {
  librarySummary: byId<HTMLElement>('librarySummary'),
  openWorkspace: byId<HTMLButtonElement>('openWorkspace'),
  statPosts: byId<HTMLElement>('statPosts'),
  statMotion: byId<HTMLElement>('statMotion'),
  statImages: byId<HTMLElement>('statImages'),
  tabAll: byId<HTMLElement>('tabAll'),
  tabMotion: byId<HTMLElement>('tabMotion'),
  tabImage: byId<HTMLElement>('tabImage'),
  selectAll: byId<HTMLInputElement>('selectAll'),
  selectAllLabel: byId<HTMLElement>('selectAllLabel'),
  downloadSelected: byId<HTMLButtonElement>('downloadSelected'),
  queueBar: byId<HTMLElement>('queueBar'),
  queueText: byId<HTMLElement>('queueText'),
  queueCount: byId<HTMLElement>('queueCount'),
  queueProgress: byId<HTMLElement>('queueProgress'),
  emptyState: byId<HTMLElement>('emptyState'),
  emptyTitle: byId<HTMLElement>('emptyTitle'),
  emptyText: byId<HTMLElement>('emptyText'),
  openBookmarks: byId<HTMLButtonElement>('openBookmarks'),
  list: byId<HTMLElement>('list'),
  loadMoreWrap: byId<HTMLElement>('loadMoreWrap'),
  loadMore: byId<HTMLButtonElement>('loadMore'),
  toast: byId<HTMLElement>('toast'),
};
const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab'));

let allRows: MediaRow[] = [];
let filteredRows: MediaRow[] = [];
let filter: Filter = 'all';
const selected = new Set<string>();
const rowStatus = new Map<string, RowStatus>();
const rowNodes = new Map<string, RowRefs>();
let visibleCount = PAGE_SIZE;

let queue: QueueTask[] = [];
let queueRunning = false;
let queueTotal = 0;
let queueFinished = 0;
let queueSucceeded = 0;
let queueFailed = 0;

let webAppUrl = DEFAULT_WEB_APP_URL;
let toastTimer: number | undefined;
let queueHideTimer: number | undefined;
let lastFocusRefresh = 0;

function showToast(message: string): void {
  ui.toast.textContent = message;
  ui.toast.classList.add('is-visible');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ui.toast.classList.remove('is-visible'), 4600);
}

function formatDate(iso: string | undefined): string {
  if (!iso) return 'Unknown date';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function typesForFilter(value: Filter): MediaDownloadType[] {
  if (value === 'motion') return ['video', 'gif'];
  if (value === 'image') return ['image'];
  return ALL_VISUAL_TYPES;
}

function typesForRow(row: MediaRow): MediaDownloadType[] {
  const types = typesForFilter(filter).filter((type) =>
    row.visual.some((media) => media.type === type),
  );
  if (types.length > 0) return types;
  return ALL_VISUAL_TYPES.filter((type) => row.visual.some((media) => media.type === type));
}

function downloadLabel(types: MediaDownloadType[]): string {
  const hasMotion = types.includes('video') || types.includes('gif');
  const hasImage = types.includes('image');
  if (hasMotion && hasImage) return 'Download media';
  if (hasMotion) return 'Download video/GIF';
  return 'Download images';
}

function rowHasUnresolvedMotion(row: MediaRow): boolean {
  return row.visual.some(
    (media) =>
      (media.type === 'video' || media.type === 'gif') && !bestMediaDownloadUrl(media),
  );
}

async function request<T>(message: unknown): Promise<T | null> {
  try {
    return (await browser.runtime.sendMessage(message)) as T;
  } catch (error) {
    console.error('[nestmark] media page message failed', error);
    return null;
  }
}

function applyFilter(): void {
  if (filter === 'motion') filteredRows = allRows.filter((row) => row.hasMotion);
  else if (filter === 'image') filteredRows = allRows.filter((row) => row.hasImage);
  else filteredRows = allRows;
  visibleCount = Math.min(Math.max(visibleCount, PAGE_SIZE), Math.max(filteredRows.length, PAGE_SIZE));
}

function updateToolbar(): void {
  const motionTotal = allRows.reduce(
    (total, row) => total + row.visual.filter((media) => media.type === 'video' || media.type === 'gif').length,
    0,
  );
  const imageTotal = allRows.reduce(
    (total, row) => total + row.visual.filter((media) => media.type === 'image').length,
    0,
  );
  const motionRows = allRows.filter((row) => row.hasMotion).length;
  const imageRows = allRows.filter((row) => row.hasImage).length;

  ui.statPosts.textContent = String(allRows.length);
  ui.statMotion.textContent = String(motionTotal);
  ui.statImages.textContent = String(imageTotal);
  ui.librarySummary.textContent = `${allRows.length} post${allRows.length === 1 ? '' : 's'} with media`;
  ui.tabAll.textContent = String(allRows.length);
  ui.tabMotion.textContent = String(motionRows);
  ui.tabImage.textContent = String(imageRows);

  for (const button of tabButtons) {
    const active = button.dataset.filter === filter;
    button.classList.toggle('is-active', active);
    button.disabled = queueRunning;
    button.setAttribute('aria-pressed', String(active));
  }

  const visibleSelected = filteredRows.filter((row) => selected.has(row.item.id)).length;
  ui.selectAll.disabled = filteredRows.length === 0 || queueRunning;
  ui.selectAll.checked = filteredRows.length > 0 && visibleSelected === filteredRows.length;
  ui.selectAll.indeterminate = visibleSelected > 0 && visibleSelected < filteredRows.length;
  ui.selectAllLabel.textContent = `Select all (${filteredRows.length})`;

  ui.downloadSelected.disabled = queueRunning || selected.size === 0;
  ui.downloadSelected.textContent = queueRunning
    ? 'Downloading…'
    : selected.size > 0
      ? `Download selected (${selected.size})`
      : 'Download selected';
}

function updateQueueUi(): void {
  if (queueTotal === 0) {
    ui.queueBar.hidden = true;
    return;
  }
  ui.queueBar.hidden = false;
  ui.queueProgress.style.width = `${Math.round((queueFinished / queueTotal) * 100)}%`;
  ui.queueCount.textContent = `${queueFinished} / ${queueTotal}`;
  if (queueRunning) {
    ui.queueText.textContent = 'Resolving media and starting downloads…';
  } else if (queueFailed > 0) {
    ui.queueText.textContent = `Done · ${queueSucceeded} started, ${queueFailed} failed`;
  } else {
    ui.queueText.textContent = `Started ${queueSucceeded} download${queueSucceeded === 1 ? '' : 's'}`;
  }
}

function rowStatusFor(id: string): RowStatus {
  return rowStatus.get(id) ?? { state: 'idle' };
}

function updateRowUi(tweetId: string): void {
  const refs = rowNodes.get(tweetId);
  const row = allRows.find((entry) => entry.item.id === tweetId);
  if (!refs || !row) return;

  const status = rowStatusFor(tweetId);
  const busy = status.state === 'queued' || status.state === 'working';
  const types = typesForRow(row);

  refs.checkbox.checked = selected.has(tweetId);
  refs.checkbox.disabled = queueRunning || busy;

  refs.button.textContent = status.state === 'error' ? 'Retry' : downloadLabel(types);
  refs.button.disabled = queueRunning || busy;

  refs.status.className = 'row-status';
  refs.status.textContent = '';
  refs.status.removeAttribute('title');
  refs.openLink.hidden = true;

  if (status.state === 'queued') {
    refs.status.textContent = 'Queued';
  } else if (status.state === 'working') {
    refs.status.textContent = 'Resolving & starting…';
  } else if (status.state === 'done') {
    refs.status.classList.add('is-done');
    refs.status.textContent = status.message ?? 'Downloads started';
    if (status.files && status.files.length > 0) {
      refs.status.title = status.files.map((file) => `Downloads/${file.filename}`).join('\n');
    }
  } else if (status.state === 'error') {
    refs.status.classList.add('is-error');
    refs.status.textContent = status.message ?? 'Download failed.';
    if (status.needsCapture) refs.openLink.hidden = false;
  }
}

function createThumb(media: MediaItem, extraCount: number): HTMLElement {
  const thumb = createEl('div', 'thumb');
  const fallbackLabel = media.type === 'gif' ? 'GIF' : media.type === 'video' ? 'VIDEO' : 'IMG';
  const fallback = createEl('span', 'thumb__fallback', fallbackLabel);
  thumb.appendChild(fallback);

  const src = media.thumbnailUrl ?? (media.type === 'image' ? media.url : undefined);
  if (src) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = media.alt ?? '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.remove());
    thumb.appendChild(img);
  }

  if (src && (media.type === 'video' || media.type === 'gif')) {
    thumb.appendChild(createEl('span', 'thumb__badge', media.type === 'gif' ? 'GIF' : 'VIDEO'));
  }
  if (extraCount > 0) {
    thumb.appendChild(createEl('span', 'thumb__more', `+${extraCount}`));
  }
  return thumb;
}

function buildRow(row: MediaRow): HTMLElement {
  const id = row.item.id;
  const root = createEl('article', 'media-row');
  root.dataset.tweetId = id;

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'row-check';
  checkbox.checked = selected.has(id);
  checkbox.setAttribute('aria-label', `Select bookmark by @${row.item.author.handle}`);
  checkbox.addEventListener('change', () => {
    if (checkbox.checked) selected.add(id);
    else selected.delete(id);
    updateToolbar();
  });

  const thumbs = createEl('div', 'thumbs');
  const shown = row.visual.slice(0, 2);
  shown.forEach((media, index) => {
    const extra = index === shown.length - 1 ? Math.max(0, row.visual.length - 2) : 0;
    thumbs.appendChild(createThumb(media, extra));
  });

  const main = createEl('div', 'row-main');
  const meta = createEl('div', 'row-meta');
  meta.appendChild(createEl('strong', undefined, row.item.author.name));
  meta.appendChild(createEl('span', undefined, `@${row.item.author.handle}`));
  meta.appendChild(createEl('span', undefined, '·'));
  meta.appendChild(createEl('span', undefined, formatDate(row.item.createdAt)));
  main.appendChild(meta);

  const text = row.item.text.trim();
  main.appendChild(createEl('p', 'row-text', text || 'Media post'));

  const badges = createEl('div', 'row-badges');
  const videos = row.visual.filter((media) => media.type === 'video').length;
  const gifs = row.visual.filter((media) => media.type === 'gif').length;
  const images = row.visual.filter((media) => media.type === 'image').length;
  if (videos > 0) badges.appendChild(createEl('span', 'badge badge--motion', `${videos} video${videos === 1 ? '' : 's'}`));
  if (gifs > 0) badges.appendChild(createEl('span', 'badge badge--motion', `${gifs} GIF${gifs === 1 ? '' : 's'} · MP4`));
  if (images > 0) badges.appendChild(createEl('span', 'badge badge--image', `${images} image${images === 1 ? '' : 's'}`));
  if (rowHasUnresolvedMotion(row)) {
    const warn = createEl('span', 'badge badge--warn', 'Needs capture on X');
    warn.title = 'Open this post on X once so Nestmark can capture its direct media URL.';
    badges.appendChild(warn);
  }
  main.appendChild(badges);

  const side = createEl('div', 'row-side');
  const status = createEl('div', 'row-status');
  const actions = createEl('div', 'row-actions');

  const openLink = document.createElement('a');
  openLink.className = 'open-x';
  openLink.href = row.item.url;
  openLink.target = '_blank';
  openLink.rel = 'noopener noreferrer';
  openLink.textContent = 'Open on X';
  openLink.hidden = true;
  openLink.title = 'Open the post, then return here and press Retry';

  const button = createEl('button', 'btn btn--small row-download', downloadLabel(typesForRow(row)));
  button.type = 'button';
  button.addEventListener('click', () => {
    const types = typesForRow(row);
    startDownloads([{ tweetId: id, handle: row.item.author.handle, types }]);
  });

  actions.appendChild(openLink);
  actions.appendChild(button);
  side.appendChild(status);
  side.appendChild(actions);

  const selection = createEl('label', 'row-selection');
  selection.appendChild(checkbox);
  root.appendChild(selection);
  root.appendChild(thumbs);
  root.appendChild(main);
  root.appendChild(side);

  rowNodes.set(id, { root, checkbox, button, status, openLink });
  updateRowUi(id);
  return root;
}

function renderList(): void {
  applyFilter();
  updateToolbar();
  rowNodes.clear();
  ui.list.replaceChildren();

  const noMedia = allRows.length === 0;
  const filteredEmpty = !noMedia && filteredRows.length === 0;

  if (noMedia || filteredEmpty) {
    ui.emptyState.hidden = false;
    ui.list.hidden = true;
    ui.loadMoreWrap.hidden = true;
    if (noMedia) {
      ui.emptyTitle.textContent = 'No media in your archive yet.';
      ui.emptyText.textContent =
        'Run Sync on x.com/i/bookmarks with the Nestmark extension. Videos, GIFs and images captured from X will show up here, ready to download.';
      ui.openBookmarks.hidden = false;
    } else {
      ui.emptyTitle.textContent = 'Nothing in this view.';
      ui.emptyText.textContent = 'Choose another media type to see your saved posts.';
      ui.openBookmarks.hidden = true;
    }
    return;
  }

  ui.emptyState.hidden = true;
  ui.list.hidden = false;

  const fragment = document.createDocumentFragment();
  for (const row of filteredRows.slice(0, visibleCount)) {
    fragment.appendChild(buildRow(row));
  }
  ui.list.appendChild(fragment);

  const hasMore = filteredRows.length > visibleCount;
  ui.loadMoreWrap.hidden = !hasMore;
  if (hasMore) {
    ui.loadMore.textContent = `Show more (${filteredRows.length - visibleCount} remaining)`;
  }
}

async function loadItems(): Promise<void> {
  try {
    const items = await getAllItems();
    const rows: MediaRow[] = [];
    for (const item of items) {
      const visual = item.media.filter(
        (media) => media.type === 'image' || media.type === 'video' || media.type === 'gif',
      );
      if (visual.length === 0) continue;
      rows.push({
        item,
        visual,
        hasMotion: visual.some((media) => media.type === 'video' || media.type === 'gif'),
        hasImage: visual.some((media) => media.type === 'image'),
      });
    }
    rows.sort((a, b) => {
      const timeA = Date.parse(a.item.createdAt ?? a.item.capturedAt) || 0;
      const timeB = Date.parse(b.item.createdAt ?? b.item.capturedAt) || 0;
      return timeB - timeA;
    });
    allRows = rows;
    const ids = new Set(rows.map((row) => row.item.id));
    for (const id of [...selected]) if (!ids.has(id)) selected.delete(id);
    for (const id of [...rowStatus.keys()]) if (!ids.has(id)) rowStatus.delete(id);
  } catch (error) {
    showToast(`Could not read your local library: ${error instanceof Error ? error.message : String(error)}`);
  }
  renderList();
}

async function processQueue(): Promise<void> {
  const worker = async (): Promise<void> => {
    while (queue.length > 0) {
      const task = queue.shift();
      if (!task) break;
      rowStatus.set(task.tweetId, { state: 'working' });
      updateRowUi(task.tweetId);
      updateQueueUi();

      const message: MediaDownloadRequest = {
        type: 'MEDIA_DOWNLOAD',
        tweetId: task.tweetId,
        handle: task.handle,
        types: task.types,
      };
      const response = await request<MediaDownloadResponse>(message);

      if (response && response.ok) {
        const count = response.files.length;
        const warning = response.warnings?.join(' · ');
        rowStatus.set(task.tweetId, {
          state: warning ? 'error' : 'done',
          files: response.files,
          message: `Started ${count} download${count === 1 ? '' : 's'}${warning ? ' · ' + warning : ''}`,
        });
        if (warning) queueFailed += 1;
        else queueSucceeded += 1;
      } else {
        rowStatus.set(task.tweetId, {
          state: 'error',
          needsCapture: response && 'needsCapture' in response ? response.needsCapture : false,
          message:
            response && 'error' in response
              ? response.error
              : 'Could not start the download.',
        });
        queueFailed += 1;
      }
      queueFinished += 1;
      updateRowUi(task.tweetId);
      updateQueueUi();
    }
  };

  await Promise.all([worker(), worker()]);
  queueRunning = false;
  queue = [];
  selected.clear();
  updateQueueUi();
  renderList();

  const parts: string[] = [];
  if (queueSucceeded > 0) {
    parts.push(`Started downloads for ${queueSucceeded} post${queueSucceeded === 1 ? '' : 's'}`);
  }
  if (queueFailed > 0) parts.push(`${queueFailed} failed`);
  showToast(
    `${parts.join(' · ')}.${queueFailed > 0 ? ' Open failed posts on X once, then press Retry.' : ' Check your browser downloads.'}`,
  );

  if (queueHideTimer !== undefined) window.clearTimeout(queueHideTimer);
  queueHideTimer = window.setTimeout(() => {
    if (!queueRunning) ui.queueBar.hidden = true;
  }, 6000);
}

function startDownloads(tasks: QueueTask[]): void {
  if (queueRunning) return;
  const valid = tasks.filter((task) => task.types.length > 0);
  if (valid.length === 0) return;

  queueRunning = true;
  queue = [...valid];
  queueTotal = valid.length;
  queueFinished = 0;
  queueSucceeded = 0;
  queueFailed = 0;
  if (queueHideTimer !== undefined) window.clearTimeout(queueHideTimer);

  for (const task of valid) {
    rowStatus.set(task.tweetId, { state: 'queued' });
    selected.delete(task.tweetId);
  }

  renderList();
  updateQueueUi();
  void processQueue();
}

async function loadSettings(): Promise<void> {
  try {
    const stored = await browser.storage.local.get('webAppUrl');
    const value = stored.webAppUrl;
    if (typeof value === 'string' && /^https?:\/\//.test(value)) {
      webAppUrl = value;
    }
  } catch {
    webAppUrl = DEFAULT_WEB_APP_URL;
  }
}

function bindEvents(): void {
  for (const button of tabButtons) {
    button.addEventListener('click', () => {
      if (queueRunning) return;
      const next = button.dataset.filter;
      if (next !== 'all' && next !== 'motion' && next !== 'image') return;
      if (next === filter) return;
      filter = next;
      selected.clear();
      visibleCount = PAGE_SIZE;
      renderList();
    });
  }

  ui.selectAll.addEventListener('change', () => {
    if (ui.selectAll.checked) {
      for (const row of filteredRows) selected.add(row.item.id);
    } else {
      for (const row of filteredRows) selected.delete(row.item.id);
    }
    renderList();
  });

  ui.downloadSelected.addEventListener('click', () => {
    const tasks: QueueTask[] = [];
    for (const row of filteredRows) {
      if (!selected.has(row.item.id)) continue;
      const types = typesForRow(row);
      if (types.length > 0) {
        tasks.push({ tweetId: row.item.id, handle: row.item.author.handle, types });
      }
    }
    startDownloads(tasks);
  });

  ui.loadMore.addEventListener('click', () => {
    visibleCount += PAGE_SIZE;
    renderList();
  });

  ui.openWorkspace.addEventListener('click', () => {
    void browser.tabs.create({ url: webAppUrl });
  });

  ui.openBookmarks.addEventListener('click', () => {
    void browser.tabs.create({ url: 'https://x.com/i/bookmarks' });
  });

  browser.runtime.onMessage.addListener((rawMessage) => {
    const message = rawMessage as RuntimeMessage | undefined;
    if (message?.type === 'MEDIA_CACHE_UPDATED') {
      const updated = message as MediaCacheUpdatedEvent;
      if (updated.tweetIds.some((id) => allRows.some((row) => row.item.id === id))) {
        void loadItems();
      }
    }
    return false;
  });

  window.addEventListener('focus', () => {
    const now = Date.now();
    if (queueRunning || now - lastFocusRefresh < 1500) return;
    lastFocusRefresh = now;
    void loadItems();
  });
}

async function init(): Promise<void> {
  bindEvents();
  updateToolbar();
  await loadSettings();
  await loadItems();
}

void init();
