import { describe, expect, it } from 'vitest';
import { parseAiAssignments } from './ai';

const ids = new Set(['1', '2', '3']);
const folders = ['Design', 'Engineering'];

describe('parseAiAssignments', () => {
  it('parses plain and fenced JSON', () => {
    expect(
      parseAiAssignments(
        '{"assignments":[{"id":"1","folder":"Design"},{"id":"2","folder":"Reading"}]}',
        ids,
        folders,
      ),
    ).toEqual([
      { id: '1', folder: 'Design' },
      { id: '2', folder: 'Reading' },
    ]);

    expect(
      parseAiAssignments('```json\n{"assignments":[{"id":"3","folder":"engineering"}]}\n```', ids, folders),
    ).toEqual([{ id: '3', folder: 'Engineering' }]);
  });

  it('extracts JSON surrounded by extra prose', () => {
    const content = 'Here you go: {"assignments":[{"id":"1","folder":"Design"}]} Hope that helps.';
    expect(parseAiAssignments(content, ids, folders)).toEqual([{ id: '1', folder: 'Design' }]);
  });

  it('drops unknown ids, duplicates, unsorted and empty folders', () => {
    const content = JSON.stringify({
      assignments: [
        { id: '1', folder: 'Design' },
        { id: '1', folder: 'Engineering' },
        { id: '999', folder: 'Design' },
        { id: '2', folder: 'Unsorted' },
        { id: '3', folder: '   ' },
      ],
    });
    expect(parseAiAssignments(content, ids, folders)).toEqual([{ id: '1', folder: 'Design' }]);
  });

  it('normalizes whitespace and truncates long folder names', () => {
    const longName = 'A'.repeat(100);
    const result = parseAiAssignments(
      JSON.stringify({ assignments: [{ id: '1', folder: '  Design   Systems  ' }, { id: '2', folder: longName }] }),
      ids,
      folders,
    );
    expect(result[0]).toEqual({ id: '1', folder: 'Design Systems' });
    expect(result[1]?.folder).toHaveLength(80);
  });

  it('throws on invalid responses', () => {
    expect(() => parseAiAssignments('not json at all', ids, folders)).toThrow(/valid JSON/);
    expect(() => parseAiAssignments('{"folders":[]}', ids, folders)).toThrow(/assignments/);
  });
});
