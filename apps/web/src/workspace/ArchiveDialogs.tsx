import { embedded } from './environment';
import { useState } from 'react';
import { createArchive, toJson, toCsv, toMarkdown, type Archive } from '@nestmark/core';
import { Modal } from '../components/Modal';
import { Icon } from '../components/Icon';
import { downloadText, fileStamp, formatNumber } from './format';
import type { Library } from './useLibrary';

export interface PendingImport {
  archive: Archive;
  warnings: string[];
  fileName: string;
}

export interface BusyState {
  label: string;
  processed: number;
  total: number;
}

interface ImportProps {
  pendingImport: PendingImport;
  close: () => void;
  runImport: (archive: Archive) => Promise<void>;
}

export function ImportDialog({ pendingImport, close, runImport }: ImportProps) {
  return (
    <Modal
      title="Import archive"
      subtitle={pendingImport.fileName}
      onClose={close}
      footer={
        <>
          <button type="button" className="ws-btn" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="ws-btn ws-btn--primary"
            onClick={() => void runImport(pendingImport.archive)}
          >
            Import {formatNumber(pendingImport.archive.items.length)}{' '}
            {pendingImport.archive.items.length === 1 ? 'bookmark' : 'bookmarks'}
          </button>
        </>
      }
    >
      <div className="import-summary">
        <div>
          <span>Valid bookmarks</span>
          <strong>{formatNumber(pendingImport.archive.items.length)}</strong>
        </div>
        <div>
          <span>Archive source</span>
          <strong>{pendingImport.archive.source}</strong>
        </div>
        <div>
          <span>Warnings</span>
          <strong>{formatNumber(pendingImport.warnings.length)}</strong>
        </div>
      </div>
      <p className="import-note">
        Bookmarks already in your library are merged. Existing folders and tags are kept. Built-in
        samples are excluded when importing real bookmarks.{' '}
        {embedded
          ? 'This restores bookmarks into the extension library. You can turn off X images in settings.'
          : 'Remote images load only if enabled in settings.'}
      </p>
      {pendingImport.warnings.length > 0 && (
        <details className="import-warnings">
          <summary>Show skipped or adjusted entries</summary>
          <ul>
            {pendingImport.warnings.slice(0, 20).map((warning, index) => (
              <li key={`${index}-${warning}`}>{warning}</li>
            ))}
          </ul>
          {pendingImport.warnings.length > 20 && (
            <p>…and {formatNumber(pendingImport.warnings.length - 20)} more.</p>
          )}
        </details>
      )}
    </Modal>
  );
}

const formats = [
  {
    label: 'JSON archive',
    note: 'Keep a backup for re-import',
    extension: 'nestmark.json',
    mime: 'application/json',
    serialize: toJson,
  },
  {
    label: 'Markdown',
    note: 'Read in a notes app',
    extension: 'md',
    mime: 'text/markdown;charset=utf-8',
    serialize: toMarkdown,
  },
  {
    label: 'CSV',
    note: 'Open in a spreadsheet',
    extension: 'csv',
    mime: 'text/csv;charset=utf-8',
    serialize: toCsv,
  },
];

export function ExportDialog({
  library,
  close,
  showToast,
}: {
  library: Library;
  close: () => void;
  showToast: (text: string) => void;
}) {
  const [all, setAll] = useState(!library.hasActiveFilters);
  const [working, setWorking] = useState(false);
  const count = all ? library.stats?.total : library.resultTotal;
  async function download(format: (typeof formats)[number]) {
    setWorking(true);
    try {
      const items = await library.collect(all);
      const archive = createArchive(items, { source: 'import', generator: 'nestmark-web/0.1.0' });
      const stamp = `${all ? 'all' : 'results'}-${items.length}-${fileStamp()}`;
      downloadText(
        `nestmark-archive-${stamp}.${format.extension}`,
        format.serialize(archive),
        format.mime,
      );
      showToast(
        `Exported ${formatNumber(items.length)} ${items.length === 1 ? 'bookmark' : 'bookmarks'}.`,
      );
      close();
    } catch (err) {
      showToast(`Export failed: ${String(err)}`);
    } finally {
      setWorking(false);
    }
  }
  return (
    <Modal
      title="Export bookmarks"
      subtitle="Files contain saved text and links. Download media separately."
      onClose={() => {
        if (!working) close();
      }}
    >
      <label className="ws-export-scope">
        Export scope
        <select
          disabled={working}
          value={all ? 'all' : 'results'}
          onChange={(e) => setAll(e.target.value === 'all')}
        >
          <option value="results">Current results ({formatNumber(library.resultTotal)})</option>
          <option value="all">All bookmarks ({formatNumber(library.stats?.total ?? 0)})</option>
        </select>
      </label>
      {formats.map((format) => (
        <button
          key={format.extension}
          className="export-choice"
          disabled={!count || working || library.searching}
          onClick={() => void download(format)}
        >
          <span>
            <strong>{format.label}</strong>
            <small>{format.note}</small>
          </span>
          <Icon name="download" />
        </button>
      ))}
    </Modal>
  );
}

export function Busy({ busy }: { busy: BusyState }) {
  return (
    <div className="ws-busy" role="status" aria-live="polite">
      <div className="ws-busy__card">
        <span className="ws-spinner" aria-hidden="true" />
        <h2>{busy.label}</h2>
        <p>
          {busy.total > 0
            ? `${formatNumber(busy.processed)} / ${formatNumber(busy.total)}`
            : 'Working locally in your browser'}
        </p>
        {busy.total > 0 && (
          <div className="ws-progress">
            <span style={{ width: `${Math.round((busy.processed / busy.total) * 100)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}
