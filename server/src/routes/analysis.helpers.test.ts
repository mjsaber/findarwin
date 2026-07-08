import { describe, it, expect } from 'vitest';
import { monthlyEquivalentFactor } from './analysis.route';

describe('monthlyEquivalentFactor', () => {
  it('monthly is 1x', () => {
    expect(monthlyEquivalentFactor('monthly')).toBe(1);
  });

  it('weekly ~4.33x/month', () => {
    expect(monthlyEquivalentFactor('weekly')).toBeCloseTo(52 / 12);
  });

  it('yearly is 1/12x/month (was projected as $0 before)', () => {
    expect(monthlyEquivalentFactor('yearly')).toBeCloseTo(1 / 12);
  });

  it('quarterly is 1/3x/month', () => {
    expect(monthlyEquivalentFactor('quarterly')).toBeCloseTo(1 / 3);
  });

  it('a $1200/yr premium projects to $1200/yr, not $0', () => {
    const yearlyPremium = -1200;
    const monthlyTotal = yearlyPremium * monthlyEquivalentFactor('yearly');
    expect(monthlyTotal * 12).toBeCloseTo(-1200);
  });
});
