export function money(n: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

export function signed(n: number): string {
  return (n >= 0 ? '+' : '') + money(n);
}

export function pct(n: number): string {
  return (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
}
