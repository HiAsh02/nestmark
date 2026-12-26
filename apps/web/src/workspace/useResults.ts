import { useCallback, useEffect, useRef, useState } from 'react';
import type { ArchiveItem } from '@nestmark/core';
import { getAllItems, getItems } from './db';
import type { SearchQuery } from './search-types';
import type { SearchClient } from './search-client';

const PAGE_SIZE = 60;
type Filters = Omit<SearchQuery, 'limit' | 'offset'>;

interface Results {
  key: string;
  ids: string[];
  items: Map<string, ArchiveItem>;
  total: number;
}
const empty: Results = { key: '', ids: [], items: new Map(), total: 0 };

// Publish IDs and their records together. Only cache the current search, and
// retain its loaded depth when an edit updates the index in the background.
export function useResults(
  client: SearchClient | null,
  filters: Filters,
  version: number,
  showToast: (text: string) => void,
) {
  const key = JSON.stringify(filters);
  const [results, setResults] = useState(empty);
  const latest = useRef(empty);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const [failed, setFailed] = useState(false);

  const invalidate = useCallback(() => {
    generation.current++;
    latest.current = empty;
    setResults(empty);
    setLoadingMore(false);
  }, []);

  const read = useCallback(
    async (append: boolean) => {
      if (!client) return;
      const previous = latest.current;
      const offset = append ? previous.ids.length : 0;
      const limit =
        append || previous.key !== key ? PAGE_SIZE : Math.max(PAGE_SIZE, previous.ids.length);
      const seq = generation.current;
      if (append) setLoadingMore(true);
      else {
        setFailed(false);
        setSearching(true);
        setLoadingMore(false);
      }
      try {
        const page = await client.search({ ...filters, offset, limit });
        if (seq !== generation.current) return;
        const rows = await getItems(page.ids);
        if (seq !== generation.current) return;
        if (rows.length !== page.ids.length) throw new Error('Library changed. Reload to refresh.');
        const items = new Map(append ? previous.items : []);
        for (const row of rows) items.set(row.id, row);
        const ids = append ? [...previous.ids, ...page.ids] : page.ids;
        const next = { key, items, ids, total: page.total };
        latest.current = next;
        setResults(next);
      } catch (err) {
        if (seq !== generation.current) return;
        setFailed(true);
        if (!append) setResults(empty);
        showToast(`Could not load bookmarks. ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        if (seq === generation.current) {
          setSearching(false);
          setLoadingMore(false);
        }
      }
    },
    [client, filters, key, showToast],
  );

  useEffect(() => {
    if (!client) return;
    void read(false);
    return () => {
      generation.current++;
    };
  }, [read, version, client]);

  const loadMore = useCallback(() => {
    if (
      failed ||
      searching ||
      loadingMore ||
      results.key !== key ||
      results.ids.length >= results.total
    )
      return;
    void read(true);
  }, [failed, read, searching, loadingMore, results, key]);

  async function collect(all: boolean, count: number) {
    if (!client || !count) throw new Error('No bookmarks in this selection.');
    const seq = generation.current;
    let items: ArchiveItem[];
    if (all) items = await getAllItems();
    else {
      if (searching || results.key !== key) throw new Error('Wait for search to finish.');
      const result = await client.search({ ...filters, offset: 0, limit: count });
      if (result.total !== count) throw new Error('Results changed. Please try again.');
      items = await getItems(result.ids);
    }
    if (items.length !== count || seq !== generation.current)
      throw new Error('Library changed. Review the selection and try again.');
    return items;
  }
  const current = results.key === key ? results : empty;
  return {
    resultIds: current.ids,
    itemsById: current.items,
    resultTotal: current.total,
    searching: searching || (!failed && results.key !== key),
    loadMore,
    invalidate,
    collect,
    resetKey: key,
  };
}
