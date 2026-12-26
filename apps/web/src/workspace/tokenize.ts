const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const TOKEN_RE = /[\p{L}\p{N}_]+/gu;

let segmenter: Intl.Segmenter | null = null;

function getSegmenter(): Intl.Segmenter {
  if (!segmenter) {
    segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
  }
  return segmenter;
}

function normalize(text: string): string {
  let value = text.normalize('NFKC').toLowerCase();
  // Treat 50,000 and 50，000 as the same number as 50000.
  let previous = '';
  while (value !== previous) {
    previous = value;
    value = value.replace(/(\d)[,，](?=\d{3}(?:\D|$))/g, '$1');
  }
  return value;
}

/**
 * Latin text is split into lowercase words. CJK runs are segmented into words
 * with Intl.Segmenter so a query like "书签管理" matches "书签管理器" without
 * requiring a server-side search engine or a large dictionary.
 */
export function tokenize(text: string): string[] {
  const normalized = normalize(text);
  if (!normalized) return [];

  const tokens: string[] = [];
  for (const match of normalized.matchAll(TOKEN_RE)) {
    const token = match[0];
    if (!token) continue;
    if (CJK_RE.test(token)) {
      for (const part of getSegmenter().segment(token)) {
        // Some engines classify an isolated Han query (e.g. 书签) as non-word
        // even though they emit that same word when indexing a sentence.
        if (part.isWordLike || CJK_RE.test(part.segment)) tokens.push(part.segment);
      }
    } else {
      tokens.push(token);
    }
  }
  return tokens;
}

export function processTerm(term: string): string {
  return normalize(term);
}
