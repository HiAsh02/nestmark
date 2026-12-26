// This entry point also redirects to History for accounts using X's new layout.
export const BOOKMARKS_URL = 'https://x.com/i/bookmarks';

export function isHistoryPath(path: string): boolean {
  return /^\/i\/history\/?$/.test(path);
}

export function isBookmarksPath(path: string): boolean {
  return /^\/i\/bookmarks\/?$/.test(path) || isHistoryPath(path);
}

export function isBookmarksUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.origin === 'https://x.com' && isBookmarksPath(url.pathname);
  } catch {
    return false;
  }
}

// X localizes the tab labels. Use the selected tab's link instead of its text.
export function historyBookmarksSelected(root: ParentNode): boolean {
  const tab = root.querySelector<HTMLAnchorElement>(
    '[data-testid="primaryColumn"] [role="tablist"] a[role="tab"][aria-selected="true"]',
  );
  return !!tab && isHistoryPath(tab.pathname) && isBookmarksUrl(tab.href);
}

export function isMediaPage(path: string): boolean {
  return isBookmarksPath(path) || /^\/[^/]+\/status\/\d+/.test(path);
}
