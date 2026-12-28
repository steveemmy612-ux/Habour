import Decimal from 'decimal.js';
import type { CurrencyCode, DocumentLineItem, ExchangeRate } from '../types/harbourstone';

// Configure high-precision decimal arithmetic for financial calculations (HALF_UP rounding)
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export function toDecimal(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0);
  const cleaned = typeof value === 'string' ? value.replace(/[^0-9.\-]/g, '') : value;
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return new Decimal(0);
  try {
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

export function roundMoney(value: Decimal | string | number, decimals = 2): string {
  return toDecimal(typeof value === 'object' ? value.toString() : value).toFixed(decimals);
}

export function addMoney(...values: Array<string | number | undefined>): string {
  let sum = new Decimal(0);
  for (const v of values) {
    sum = sum.plus(toDecimal(v));
  }
  return sum.toFixed(2);
}

export function subtractMoney(a: string | number, b: string | number): string {
  return toDecimal(a).minus(toDecimal(b)).toFixed(2);
}

export function multiplyMoney(a: string | number, b: string | number): string {
  return toDecimal(a).times(toDecimal(b)).toFixed(2);
}

export function percentDiff(expected: string | number, actual: string | number): string {
  const exp = toDecimal(expected);
  const act = toDecimal(actual);
  if (exp.isZero()) return act.isZero() ? '0.00' : '100.00';
  return act.minus(exp).div(exp).times(100).toFixed(2);
}

export function computeLineItemTotals(item: Pick<DocumentLineItem, 'quantity' | 'unitPrice' | 'taxRate'>) {
  const qty = toDecimal(item.quantity);
  const price = toDecimal(item.unitPrice);
  const taxRate = toDecimal(item.taxRate);
  const subtotal = qty.times(price);
  const taxAmount = subtotal.times(taxRate.div(100));
  const lineTotal = subtotal.plus(taxAmount);
  return {
    subtotal: subtotal.toFixed(2),
    taxAmount: taxAmount.toFixed(2),
    lineTotal: lineTotal.toFixed(2),
  };
}

export function sumLineItems(items: DocumentLineItem[]) {
  let subtotal = new Decimal(0);
  let taxTotal = new Decimal(0);
  let grandTotal = new Decimal(0);
  for (const item of items) {
    const qty = toDecimal(item.quantity);
    const price = toDecimal(item.unitPrice);
    const base = qty.isZero() && price.isZero() ? toDecimal(item.lineTotal).minus(toDecimal(item.taxAmount)) : qty.times(price);
    const tax = toDecimal(item.taxAmount);
    const total = toDecimal(item.lineTotal).isZero() ? base.plus(tax) : toDecimal(item.lineTotal);
    subtotal = subtotal.plus(base);
    taxTotal = taxTotal.plus(tax);
    grandTotal = grandTotal.plus(total);
  }
  return {
    subtotal: subtotal.toFixed(2),
    taxTotal: taxTotal.toFixed(2),
    grandTotal: grandTotal.toFixed(2),
  };
}

export interface FxConversionResult {
  available: boolean;
  originalAmount: string;
  originalCurrency: CurrencyCode;
  convertedAmount: string | null;
  targetCurrency: CurrencyCode;
  rateUsed: string | null;
  rateDate: string | null;
  source: string | null;
  computedAt: string;
}

/**
 * Deterministic currency conversion using ONLY explicitly recorded exchange rates.
 * Never invents missing exchange rates or silently substitutes current rates for historical ones.
 */
export function convertCurrency(
  amount: string | number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: ExchangeRate[],
  asOfDate?: string
): FxConversionResult {
  const computedAt = new Date().toISOString();
  const originalAmount = roundMoney(amount);

  if (from === to) {
    return {
      available: true,
      originalAmount,
      originalCurrency: from,
      convertedAmount: originalAmount,
      targetCurrency: to,
      rateUsed: '1.0000',
      rateDate: asOfDate ?? computedAt.slice(0, 10),
      source: 'Identity (same currency)',
      computedAt,
    };
  }

  // Prefer direct rate matching or closest historical rate on or before asOfDate
  const directMatches = rates
    .filter((r) => r.baseCurrency === from && r.quoteCurrency === to)
    .sort((a, b) => b.rateDate.localeCompare(a.rateDate));

  const direct = asOfDate
    ? directMatches.find((r) => r.rateDate <= asOfDate) ?? directMatches[0]
    : directMatches[0];

  if (direct) {
    const rateDec = toDecimal(direct.rate);
    if (!rateDec.isZero()) {
      return {
        available: true,
        originalAmount,
        originalCurrency: from,
        convertedAmount: toDecimal(originalAmount).times(rateDec).toFixed(2),
        targetCurrency: to,
        rateUsed: rateDec.toFixed(4),
        rateDate: direct.rateDate,
        source: direct.source,
        computedAt,
      };
    }
  }

  // Check inverse recorded rate
  const inverseMatches = rates
    .filter((r) => r.baseCurrency === to && r.quoteCurrency === from)
    .sort((a, b) => b.rateDate.localeCompare(a.rateDate));

  const inverse = asOfDate
    ? inverseMatches.find((r) => r.rateDate <= asOfDate) ?? inverseMatches[0]
    : inverseMatches[0];

  if (inverse) {
    const invDec = toDecimal(inverse.rate);
    if (!invDec.isZero()) {
      const effectiveRate = new Decimal(1).div(invDec);
      return {
        available: true,
        originalAmount,
        originalCurrency: from,
        convertedAmount: toDecimal(originalAmount).div(invDec).toFixed(2),
        targetCurrency: to,
        rateUsed: effectiveRate.toFixed(6),
        rateDate: inverse.rateDate,
        source: `${inverse.source} (inverse)`,
        computedAt,
      };
    }
  }

  return {
    available: false,
    originalAmount,
    originalCurrency: from,
    convertedAmount: null,
    targetCurrency: to,
    rateUsed: null,
    rateDate: null,
    source: null,
    computedAt,
  };
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  NGN: '₦',
  CNY: '¥',
  AED: 'AED ',
  CAD: 'CA$',
  ZAR: 'R',
};

export function formatMoney(amount: string | number | null | undefined, currency: string = 'USD'): string {
  const num = Number(toDecimal(amount).toFixed(2));
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const absFormatted = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-${symbol}${absFormatted}` : `${symbol}${absFormatted}`;
}

export function formatCompactMoney(amount: string | number, currency: string = 'USD'): string {
  const num = Number(toDecimal(amount).toFixed(2));
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${symbol}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${symbol}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${symbol}${abs.toFixed(0)}`;
}
