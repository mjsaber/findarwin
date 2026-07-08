/**
 * Shared UTC date helpers. The app standardizes on UTC for all date-boundary
 * math so the same data yields the same buckets/totals regardless of the
 * server's local timezone.
 */

/**
 * Inclusive end-of-range for a filter's `endDate`. A date-only string
 * ("YYYY-MM-DD") parses to UTC midnight, which would exclude everything later
 * that day; extend it to the last millisecond of that UTC day. Strings that
 * already carry a time component are returned as-is.
 */
export function endOfDayUtc(dateStr: string): Date {
  const trimmed = dateStr.trim();
  const parsed = new Date(trimmed);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(parsed.getTime() + 24 * 60 * 60 * 1000 - 1);
  }
  return parsed;
}

/**
 * Bucket key for a timestamp, computed in UTC. `day`/`month` return the UTC
 * calendar period; `week` returns the UTC Monday of that week.
 */
export function periodKeyUtc(date: Date, groupBy: string): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');

  switch (groupBy) {
    case 'month':
      return `${year}-${month}`;
    case 'week': {
      const d = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
      );
      // Move to Monday (UTC): getUTCDay() is 0(Sun)..6(Sat).
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      const wy = d.getUTCFullYear();
      const wm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const wd = String(d.getUTCDate()).padStart(2, '0');
      return `${wy}-${wm}-${wd}`;
    }
    case 'day':
    default:
      return `${year}-${month}-${day}`;
  }
}
