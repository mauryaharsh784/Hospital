/**
 * Financial math helpers using integer minor units (paise for INR).
 * Never use floating-point arithmetic for stored money.
 */
export function formatINR(amountMinor: number | bigint): string {
  const num = typeof amountMinor === 'bigint' ? Number(amountMinor) : amountMinor;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num / 100);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number | bigint): number {
  const num = typeof paise === 'bigint' ? Number(paise) : paise;
  return Number((num / 100).toFixed(2));
}

export function computePercentagePaise(amountMinor: number, percent: number): number {
  return Math.round((amountMinor * percent) / 100);
}
