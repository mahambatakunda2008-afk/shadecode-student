import { describe, expect, it } from "vitest";
import { convertMoney, formatMinorUnits, money, parseMajorAmount, type ExchangeRate } from "./currency";

const usdToZwg: ExchangeRate = {
  baseCurrency: "USD" as ExchangeRate["baseCurrency"],
  quoteCurrency: "ZWG" as ExchangeRate["quoteCurrency"],
  numerator: "2700",
  denominator: "1",
  effectiveAt: "2026-12-19T00:00:00.000Z",
  source: "Test fixture only",
};

describe("shared money primitives", () => {
  it("parses decimal input without floating-point storage", () => {
    expect(parseMajorAmount("12.34", "USD")).toEqual({ amountMinor: 1234, currency: "USD" });
    expect(parseMajorAmount("-0.50", "USD").amountMinor).toBe(-50);
  });

  it("rejects excess precision and malformed input", () => {
    expect(() => parseMajorAmount("1.001", "USD")).toThrow(/decimal places/);
    expect(() => parseMajorAmount("1,000.00", "USD")).toThrow(/plain decimal/);
  });

  it("converts with an explicit rate and preserves minor units", () => {
    expect(convertMoney(money(100, "USD"), usdToZwg)).toEqual({ amountMinor: 270000, currency: "ZWG" });
  });

  it("rounds half away from zero", () => {
    const rate: ExchangeRate = { ...usdToZwg, numerator: "1", denominator: "2" };
    expect(convertMoney(money(1, "USD"), rate)).toEqual({ amountMinor: 1, currency: "ZWG" });
    expect(convertMoney(money(-1, "USD"), rate)).toEqual({ amountMinor: -1, currency: "ZWG" });
  });

  it("formats very large balances exactly without floating-point conversion", () => {
    expect(formatMinorUnits("9007199254740993123", "USD")).toContain("90,071,992,547,409,931.23");
    expect(formatMinorUnits("-125", "USD")).toContain("-1.25");
    expect(formatMinorUnits("125", "JPY")).toContain("125");
    expect(() => formatMinorUnits("1.2", "USD")).toThrow(/integer/);
  });

  it("rejects mismatched or unprovenanced rates", () => {
    expect(() => convertMoney(money(100, "ZAR"), usdToZwg)).toThrow(/base currency/);
    expect(() => convertMoney(money(100, "USD"), { ...usdToZwg, source: "" })).toThrow(/source is required/);
  });
});
