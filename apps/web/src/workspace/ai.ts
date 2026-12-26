import type { ArchiveItem } from '@nestmark/core';

export interface AiSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AiAssignment {
  id: string;
  folder: string;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  apiKey: '',
};

const STORAGE_KEY = 'nestmark.ai.settings';

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    return {
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : DEFAULT_AI_SETTINGS.baseUrl,
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : DEFAULT_AI_SETTINGS.model,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    };
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function forgetAiSettings(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function saveAiSettings(settings: AiSettings, rememberKey = false): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        baseUrl: settings.baseUrl.trim() || DEFAULT_AI_SETTINGS.baseUrl,
        model: settings.model.trim() || DEFAULT_AI_SETTINGS.model,
        apiKey: rememberKey ? settings.apiKey.trim() : '',
      }),
    );
  } catch {
    // Private browsing or a full quota: the settings simply won't persist.
  }
}

function extractJson(content: string): unknown {
  let text = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced && fenced[1]) text = fenced[1].trim();

  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // Fall through to the helpful error below.
      }
    }
  }
  throw new Error('The AI response did not contain valid JSON.');
}

/**
 * Defensive parser for model output: only ids we sent are accepted, duplicates
 * are dropped, folder names are sanitized and existing folder casing is reused.
 */
export function parseAiAssignments(
  content: string,
  validIds: ReadonlySet<string>,
  existingFolders: string[],
): AiAssignment[] {
  const parsed = extractJson(content);
  let list: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    list = Array.isArray(record.assignments) ? record.assignments : null;
  }
  if (!list) {
    throw new Error('The AI response was missing an "assignments" array.');
  }

  const canonical = new Map(existingFolders.map((folder) => [folder.toLowerCase(), folder]));
  const seen = new Set<string>();
  const assignments: AiAssignment[] = [];

  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    const id =
      typeof record.id === 'string' || typeof record.id === 'number'
        ? String(record.id)
        : '';
    if (!id || !validIds.has(id) || seen.has(id)) continue;

    const rawFolder = typeof record.folder === 'string' ? record.folder : '';
    const cleaned = rawFolder.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!cleaned || ['unsorted', '__new__'].includes(cleaned.toLowerCase())) continue;

    const folder = canonical.get(cleaned.toLowerCase()) ?? cleaned;
    seen.add(id);
    assignments.push({ id, folder });
  }

  return assignments;
}

function extractMessageContent(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const choices = (data as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0] as { message?: { content?: unknown } };
  const content = first?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const text = content
      .map((part) =>
        part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
          ? (part as { text: string }).text
          : '',
      )
      .join('');
    return text || null;
  }
  return null;
}

const SYSTEM_PROMPT = `You organize saved X bookmarks into folders. Reply with JSON only, no markdown.
Rules:
- Assign every bookmark id to exactly one folder.
- Reuse an existing folder when it genuinely fits; otherwise create a short, specific folder name (1-3 words, Title Case).
- Never assign to "Unsorted" unless the bookmark has no discernible topic.
- Output shape: {"assignments":[{"id":"...","folder":"..."}]}
- Include every bookmark id exactly once.`;

export async function classifyBookmarks(
  items: ArchiveItem[],
  existingFolders: string[],
  settings: AiSettings,
  signal?: AbortSignal,
): Promise<AiAssignment[]> {
  const apiKey = settings.apiKey.trim();
  const model = settings.model.trim();
  if (!apiKey) throw new Error('Add an API key first.');
  if (!model) throw new Error('Add a model name first.');
  if (items.length === 0) return [];

  let endpoint: string;
  try {
    const base = new URL(settings.baseUrl.trim());
    if (base.protocol !== 'http:' && base.protocol !== 'https:') throw new Error('bad protocol');
    endpoint = `${base.toString().replace(/\/+$/, '')}/chat/completions`;
  } catch {
    throw new Error('Base URL must be a valid http:// or https:// address.');
  }

  const payload = {
    existingFolders: existingFolders.slice(0, 40),
    bookmarks: items.map((item) => ({
      id: item.id,
      author: `@${item.author.handle}`,
      text: item.text.slice(0, 700),
      ...(item.folder ? { currentFolder: item.folder } : {}),
    })),
  };

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(payload) },
        ],
      }),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error(
      'Could not reach the AI endpoint. Check the URL, your network, and whether the provider allows browser (CORS) requests.',
    );
  }

  const rawText = await response.text();
  let data: unknown = null;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = null;
  }

  if (!response.ok) {
    const apiMessage =
      data && typeof data === 'object'
        ? (data as { error?: { message?: unknown } }).error?.message
        : undefined;
    throw new Error(
      typeof apiMessage === 'string' && apiMessage
        ? `AI provider error (${response.status}): ${apiMessage}`
        : `AI provider returned HTTP ${response.status}.`,
    );
  }

  const content = extractMessageContent(data);
  if (!content) throw new Error('The AI provider returned an empty response.');
  return parseAiAssignments(content, new Set(items.map((item) => item.id)), existingFolders);
}
