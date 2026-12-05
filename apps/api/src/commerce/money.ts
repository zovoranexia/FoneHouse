/** All order arithmetic is done in integer cents so sums never drift (0.1 + 0.2 ≠ 0.3 in floating point). */
export const toCents = (amount: number | string | { toString(): string }): number => Math.round(Number(amount.toString()) * 100);
export const fromCents = (cents: number): number => Math.round(cents) / 100;
export const formatUsd = (amount: number | string | { toString(): string }): string => `$${Number(amount.toString()).toFixed(2)}`;
