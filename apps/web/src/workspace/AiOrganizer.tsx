import { useEffect, useRef, useState } from 'react';
import type { ArchiveItem } from '@nestmark/core';
import { Modal } from '../components/Modal';
import { classifyBookmarks, loadAiSettings, saveAiSettings } from './ai';
import { getAllItems, updateFolders } from './db';
import { formatNumber } from './format';
import type { LibraryStats } from './search-types';

interface Props {
  stats: LibraryStats;
  closeAi: () => void;
  refreshAfterLibraryChange: () => Promise<void>;
  showToast: (message: string) => void;
}

export function AiOrganizer({ stats, closeAi, refreshAfterLibraryChange, showToast }: Props) {
  const [aiSettings, setAiSettings] = useState(loadAiSettings);
  const [rememberKey, setRememberKey] = useState(Boolean(aiSettings.apiKey));
  const [aiScope, setAiScope] = useState<'unsorted' | 'newest'>(
    stats.folders.Unsorted ? 'unsorted' : 'newest',
  );
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [shareFolderNames, setShareFolderNames] = useState(false);
  const aiRequest = useRef<AbortController | null>(null);
  const [suggestions, setSuggestions] = useState<
    Array<{
      id: string;
      expected: ArchiveItem;
      folder: string;
    }>
  >([]);

  useEffect(() => () => aiRequest.current?.abort(), []);
  const handleRunAi = async () => {
    if (aiRunning) return;
    const request = new AbortController();
    aiRequest.current = request;
    const timer = window.setTimeout(() => request.abort(), 60_000);
    setAiError(null);
    setAiRunning(true);
    try {
      const all = await getAllItems();
      if (request.signal.aborted) return;
      const timeOf = (item: ArchiveItem) => Date.parse(item.createdAt ?? item.capturedAt) || 0;
      const sorted = all.sort((a, b) => timeOf(b) - timeOf(a));
      const pool = aiScope === 'unsorted' ? sorted.filter((item) => !item.folder) : sorted;
      const candidates = pool.slice(0, 30);
      if (!candidates.length) throw new Error('No bookmarks match that scope yet.');
      const existingFolders = Object.keys(stats?.folders ?? {})
        .filter((name) => name !== 'Unsorted')
        .sort((a, b) => a.localeCompare(b));
      saveAiSettings(aiSettings, rememberKey);
      const assignments = await classifyBookmarks(
        candidates,
        shareFolderNames ? existingFolders : [],
        aiSettings,
        request.signal,
      );
      if (request.signal.aborted) return;
      const byId = new Map(candidates.map((item) => [item.id, item]));
      const changes = assignments.flatMap(({ id, folder }) => {
        const expected = byId.get(id);
        return expected && expected.folder !== folder ? [{ id, folder, expected }] : [];
      });
      if (!changes.length) throw new Error('The model suggested no folder changes.');
      setSuggestions(changes);
    } catch (err) {
      if (aiRequest.current === request) {
        setAiError(
          request.signal.aborted ? 'Request interrupted or timed out. Try again.' : String(err),
        );
      }
    } finally {
      window.clearTimeout(timer);
      if (aiRequest.current === request) {
        aiRequest.current = null;
        setAiRunning(false);
      }
    }
  };

  const applySuggestions = async () => {
    if (aiRunning) return;
    setAiRunning(true);
    try {
      const updated = await updateFolders(suggestions);
      closeAi();
      await refreshAfterLibraryChange();
      showToast(
        `Filed ${updated.length} bookmarks. ${suggestions.length - updated.length} changed elsewhere and were skipped.`,
      );
    } catch (err) {
      showToast(`Could not finish organizing. Reload to check your library. ${String(err)}`);
    } finally {
      setAiRunning(false);
    }
  };

  return (
    <Modal
      title={suggestions.length ? 'Review folder changes' : 'Organize with AI'}
      subtitle={
        suggestions.length
          ? 'Only the listed changes will be applied.'
          : 'Use your own OpenAI-compatible endpoint and key.'
      }
      onClose={closeAi}
      footer={
        <>
          <button type="button" className="ws-btn" onClick={closeAi}>
            Cancel
          </button>
          <button
            type="button"
            className="ws-btn ws-btn--primary"
            disabled={
              aiRunning ||
              !aiSettings.apiKey.trim() ||
              !aiSettings.model.trim() ||
              !aiSettings.baseUrl.trim()
            }
            onClick={() => (suggestions.length ? void applySuggestions() : void handleRunAi())}
          >
            {suggestions.length
              ? `Apply ${suggestions.length} changes`
              : aiRunning
                ? 'Asking your provider…'
                : 'Suggest folders'}
          </button>
        </>
      }
    >
      {suggestions.length ? (
        <ul className="ai-result__list">
          {suggestions.map(({ id, expected, folder }) => (
            <li key={id}>
              <span>
                {(expected.text || `Media post by @${expected.author.handle}`).slice(0, 96)}
              </span>
              <strong>
                {expected.folder ?? 'Unsorted'} → {folder}
              </strong>
            </li>
          ))}
        </ul>
      ) : (
        <div className="ai-form">
          <p className="ai-intro">
            Your provider receives up to 30 post excerpts, IDs, handles and current folders. Review
            suggestions before changing your library.
          </p>
          <div className="ai-grid">
            <label className="ai-field">
              <span>API base URL</span>
              <input
                disabled={aiRunning}
                value={aiSettings.baseUrl}
                onChange={(event) =>
                  setAiSettings({ ...aiSettings, baseUrl: event.target.value, apiKey: '' })
                }
                placeholder="https://api.openai.com/v1"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <label className="ai-field">
              <span>Model</span>
              <input
                disabled={aiRunning}
                value={aiSettings.model}
                onChange={(event) => setAiSettings({ ...aiSettings, model: event.target.value })}
                placeholder="gpt-4o-mini"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
          </div>
          <label className="ai-field">
            <span>API key</span>
            <input
              disabled={aiRunning}
              type="password"
              value={aiSettings.apiKey}
              onChange={(event) => setAiSettings({ ...aiSettings, apiKey: event.target.value })}
              placeholder="sk-…"
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={rememberKey}
              disabled={aiRunning}
              onChange={(event) => setRememberKey(event.target.checked)}
            />{' '}
            Remember key on this browser
          </label>
          <p className="ai-hint">
            Saved keys use localStorage. Starting a request saves the model and endpoint. Uncheck to
            remove a saved key on the next request, or use Forget AI settings.
          </p>

          <fieldset className="ai-scope">
            <legend>Choose up to 30 posts from the whole library</legend>
            <label className={aiScope === 'unsorted' ? 'is-checked' : ''}>
              <input
                type="radio"
                name="ai-scope"
                checked={aiScope === 'unsorted'}
                disabled={(stats?.folders.Unsorted ?? 0) === 0 || aiRunning}
                onChange={() => setAiScope('unsorted')}
              />
              <span>
                <strong>Unsorted bookmarks only</strong>
                <small>
                  {formatNumber(stats?.folders.Unsorted ?? 0)} available · up to 30 per run
                </small>
              </span>
            </label>
            <label className={aiScope === 'newest' ? 'is-checked' : ''}>
              <input
                type="radio"
                name="ai-scope"
                checked={aiScope === 'newest'}
                disabled={aiRunning}
                onChange={() => setAiScope('newest')}
              />
              <span>
                <strong>Newest by publication date</strong>
                <small>
                  {formatNumber(Math.min(stats?.total ?? 0, 30))} posts · existing folders may
                  change
                </small>
              </span>
            </label>
          </fieldset>

          <label>
            <input
              type="checkbox"
              checked={shareFolderNames}
              disabled={aiRunning}
              onChange={(event) => setShareFolderNames(event.target.checked)}
            />{' '}
            Include up to 40 library folder names
          </label>
          <p className="ai-hint">
            Search filters don’t apply here. Each excerpt includes up to 700 characters.
          </p>
          {aiError && (
            <div className="ai-error" role="alert">
              {aiError}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
