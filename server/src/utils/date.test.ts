import { describe, it, expect } from 'vitest';
import { endOfDayUtc, periodKeyUtc } from './date';

describe('endOfDayUtc', () => {
  it('extends a date-only string to the last ms of that UTC day', () => {
    expect(endOfDayUtc('2026-03-31').toISOString()).toBe('2026-03-31T23:59:59.999Z');
  });

  it('leaves a string with a time component unchanged', () => {
    expect(endOfDayUtc('2026-03-31T10:00:00.000Z').toISOString()).toBe(
      '2026-03-31T10:00:00.000Z'
    );
  });
});

describe('periodKeyUtc', () => {
  // 23:30Z is still the 31st in UTC; a local-time impl in a positive-offset TZ
  // would roll it to Apr 1. getUTC* keeps it deterministic on any runner.
  const lateNight = new Date('2026-03-31T23:30:00.000Z');

  it('buckets by UTC day', () => {
    expect(periodKeyUtc(lateNight, 'day')).toBe('2026-03-31');
  });

  it('buckets by UTC month', () => {
    expect(periodKeyUtc(lateNight, 'month')).toBe('2026-03');
  });

  it('buckets by UTC week (Monday)', () => {
    // 2026-03-31 is a Tuesday; its Monday is 2026-03-30.
    expect(periodKeyUtc(lateNight, 'week')).toBe('2026-03-30');
  });
});
