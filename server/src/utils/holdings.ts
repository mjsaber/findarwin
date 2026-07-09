export interface ValuationLike {
  amount: number;
  asOf: Date;
  createdAt: Date;
  source?: string;
  note?: string | null;
}

/**
 * The current valuation of a holding: the highest `asOf`, tie-broken by the
 * later `createdAt`. Shared by the holdings list and the net-worth summary so
 * they can never disagree.
 */
export function latestValuation<T extends ValuationLike>(valuations: T[]): T | null {
  if (valuations.length === 0) return null;
  return [...valuations].sort((a, b) => {
    const d = new Date(b.asOf).getTime() - new Date(a.asOf).getTime();
    return d !== 0 ? d : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  })[0];
}
