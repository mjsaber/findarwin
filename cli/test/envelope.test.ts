import { describe, it, expect } from 'vitest';
import { ok, fail, SCHEMA_VERSION } from '../src/envelope';

describe('envelope', () => {
  it('ok envelope carries versioned data + asOf', () => {
    const e = ok({ x: 1 }, { source: 'test' });
    expect(e.schemaVersion).toBe(SCHEMA_VERSION);
    expect(e.ok).toBe(true);
    expect(e.data).toEqual({ x: 1 });
    expect(e.error).toBeNull();
    expect(typeof e.meta.asOf).toBe('string');
    expect(e.meta.source).toBe('test');
  });

  it('fail envelope carries the error and null data', () => {
    const e = fail('boom');
    expect(e.ok).toBe(false);
    expect(e.data).toBeNull();
    expect(e.error).toBe('boom');
  });
});
