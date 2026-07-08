import { describe, it, expect, afterEach } from 'vitest';
import {
  parseJsonArrayResponse,
  categorizeTransactionsAI,
} from './ai.service';
import { __setAiProviderForTests } from './ai.provider';

function fakeProvider(response: string) {
  __setAiProviderForTests({ generateText: async () => response });
}

afterEach(() => {
  // Restore the global test default (AI off).
  __setAiProviderForTests(null);
});

describe('parseJsonArrayResponse', () => {
  it('parses a bare JSON array', () => {
    expect(parseJsonArrayResponse('[{"id":"1"}]')).toEqual([{ id: '1' }]);
  });

  it('strips ```json fences', () => {
    expect(parseJsonArrayResponse('```json\n[{"id":"1"}]\n```')).toEqual([{ id: '1' }]);
  });

  it('strips uppercase ```JSON fences', () => {
    expect(parseJsonArrayResponse('```JSON\n[{"id":"1"}]\n```')).toEqual([{ id: '1' }]);
  });

  it('recovers the array from an object wrapper', () => {
    expect(parseJsonArrayResponse('{"results":[{"id":"1"}]}')).toEqual([{ id: '1' }]);
  });

  it('recovers the array despite surrounding prose', () => {
    expect(parseJsonArrayResponse('Sure! [{"id":"1"}] hope this helps')).toEqual([
      { id: '1' },
    ]);
  });

  it('returns null for non-JSON', () => {
    expect(parseJsonArrayResponse('not json at all')).toBeNull();
  });

  it('returns null when there is no array', () => {
    expect(parseJsonArrayResponse('{"foo":"bar"}')).toBeNull();
  });
});

describe('categorizeTransactionsAI', () => {
  const txns = [
    { id: 't1', description: 'WHOLE FOODS', amount: -50 },
    { id: 't2', description: 'NETFLIX', amount: -15 },
  ];

  it('drops results whose id was not in the input (no cache poisoning)', async () => {
    fakeProvider(
      JSON.stringify([
        { id: 't1', category: 'Groceries', confidence: 0.9 },
        { id: 'hallucinated', category: 'Dining', confidence: 0.8 },
      ])
    );
    const result = await categorizeTransactionsAI(txns);
    expect(result).not.toBeNull();
    expect(result!.map((r) => r.id)).toEqual(['t1']);
    expect(result![0].category).toBe('Groceries');
  });

  it('recovers when the model wraps the array in an object', async () => {
    fakeProvider('{"results":[{"id":"t2","category":"Entertainment","confidence":0.7}]}');
    const result = await categorizeTransactionsAI(txns);
    expect(result).not.toBeNull();
    expect(result!.map((r) => r.id)).toEqual(['t2']);
  });

  it('coerces an unknown category to Other', async () => {
    fakeProvider(JSON.stringify([{ id: 't1', category: 'Nonsense', confidence: 0.9 }]));
    const result = await categorizeTransactionsAI(txns);
    expect(result![0].category).toBe('Other');
  });

  it('returns null on unparseable output (caller falls back to heuristics)', async () => {
    fakeProvider('the model refused to answer');
    const result = await categorizeTransactionsAI(txns);
    expect(result).toBeNull();
  });
});
