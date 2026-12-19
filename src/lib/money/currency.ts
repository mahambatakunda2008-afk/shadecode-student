/**
 * Shared money primitives for ShadeCode web and native clients.
 *
 * Amounts are stored as integer minor units. FX rates are explicit rational
 * values (target major units per source major unit) with source provenance
 * carried by the caller. This module never fetches or invents exchange rates.
 */
export type CurrencyCode = string & { readonly __currencyCode: unique symbol };

export interface Money {
  amountMinor: number;
  currency: CurrencyCode;
}

export interface ExchangeRate {
  baseCurrency: CurrencyCode;
  quoteCurrency: CurrencyCode;
  numerator: string;
  denominator: string;
  effectiveAt: string;
  source: string;
}

export function currencyCode(value: string): CurrencyCode {
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) throw new Error("Currency must be a three-letter ISO-style code");
  return normalized as CurrencyCode;
}

export function money(amountMinor: number, currency: string): Money {
  if (!Number.isSafeInteger(amountMinor)) throw new Error("Money amount must be a safe integer in minor units");
  return { amountMinor, currency: currencyCode(currency) };
}

export function parseMajorAmount(value: string, currency: string, minorUnitDigits = 2): Money {
  if (!Number.isInteger(minorUnitDigits) || minorUnitDigits < 0 || minorUnitDigits > 4) {
    throw new Error("Minor-unit digits must be an integer from 0 to 4");
  }
  const normalized = value.trim();
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/.exec(normalized);
  if (!match) throw new Error("Amount must be a plain decimal number");
  const fraction = match[3] ?? "";
  if (fraction.length > minorUnitDigits) throw new Error("Amount has more decimal places than the currency supports");
  const scale = 10 ** minorUnitDigits;
  const whole = Number(match[2]);
  const fractional = Number((fraction + "0".repeat(minorUnitDigits)).slice(0, minorUnitDigits) || "0");
  const absolute = whole * scale + fractional;
  if (!Number.isSafeInteger(absolute)) throw new Error("Amount exceeds the supported safe range");
  return money(match[1] === "-" ? -absolute : absolute, currency);
}

/** Format integer minor units without converting large balances through floating point. */
export function formatMinorUnits(minor: string | bigint | number, currency: string, locale = "en"): string {
  const code = currencyCode(currency);
  const digits = defaultMinorUnitDigits[code] ?? 2;
  if (typeof minor === "number" && !Number.isSafeInteger(minor)) {
    throw new Error("Money amount must be a safe integer in minor units");
  }
  const raw = typeof minor === "bigint" ? minor.toString() : String(minor);
  if (!/^-?\d+$/.test(raw)) throw new Error("Minor-unit amount must be an integer");
  const value = BigInt(raw);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const scale = 10n ** BigInt(digits);
  const whole = absolute / scale;
  const fraction = (absolute % scale).toString().padStart(digits, "0");
  const groupedWhole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(whole);
  const parts = new Intl.NumberFormat(locale, {
    style: "currency", currency: code,
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).formatToParts(negative ? -1 : 0);
  let integerWritten = false;
  return parts.map((part) => {
    if (part.type === "integer" && !integerWritten) {
      integerWritten = true;
      return groupedWhole;
    }
    if (part.type === "fraction") return fraction;
    return part.value;
  }).join("");
}

export function formatMoney(value: Money, locale = "en"): string {
  const digits = defaultMinorUnitDigits[value.currency] ?? 2;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: value.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value.amountMinor / (10 ** digits));
}

/** Convert using an explicit, auditable rate. Rounds half away from zero. */
export function convertMoney(
  value: Money,
  rate: ExchangeRate,
  sourceMinorDigits = defaultMinorUnitDigits[value.currency] ?? 2,
  targetMinorDigits = defaultMinorUnitDigits[rate.quoteCurrency] ?? 2,
): Money {
  if (value.currency !== rate.baseCurrency) throw new Error("Exchange-rate base currency does not match the money amount");
  if (rate.baseCurrency === rate.quoteCurrency) throw new Error("Exchange rate must convert between different currencies");
  if (!/^\d{4}-\d{2}-\d{2}T/.test(rate.effectiveAt) || Number.isNaN(Date.parse(rate.effectiveAt))) {
    throw new Error("Exchange rate must have a valid effective timestamp");
  }
  if (!rate.source.trim()) throw new Error("Exchange-rate source is required");
  if (!/^\d+$/.test(rate.numerator) || !/^\d+$/.test(rate.denominator) || BigInt(rate.denominator) === 0n) {
    throw new Error("Exchange rate must be a positive integer ratio");
  }
  if (![sourceMinorDigits, targetMinorDigits].every((n) => Number.isInteger(n) && n >= 0 && n <= 4)) {
    throw new Error("Minor-unit digits must be integers from 0 to 4");
  }

  const numerator = BigInt(value.amountMinor) * BigInt(rate.numerator) * (10n ** BigInt(targetMinorDigits));
  const denominator = BigInt(rate.denominator) * (10n ** BigInt(sourceMinorDigits));
  const sign = numerator < 0n ? -1n : 1n;
  const absolute = numerator < 0n ? -numerator : numerator;
  const rounded = ((absolute * 2n + denominator) / (2n * denominator)) * sign;
  const result = Number(rounded);
  if (!Number.isSafeInteger(result)) throw new Error("Converted amount exceeds the supported safe range");
  return money(result, rate.quoteCurrency);
}

export const defaultMinorUnitDigits: Readonly<Record<string, number>> = Object.freeze({
  JPY: 0, KRW: 0, USD: 2, ZWG: 2, ZAR: 2, BWP: 2, KES: 2, NGN: 2, GHS: 2, GBP: 2, EUR: 2,
});
