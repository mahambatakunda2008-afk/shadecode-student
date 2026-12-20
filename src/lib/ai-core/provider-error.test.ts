import { describe, expect, it } from "vitest";
import { ProviderRequestError } from "./provider-error";

describe("ProviderRequestError", () => {
  it("preserves a valid retry delay", () => {
    const error = new ProviderRequestError("rate limited", 1250.2);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("ProviderRequestError");
    expect(error.message).toBe("rate limited");
    expect(error.retryAfterMs).toBe(1251);
  });

  it.each([undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "omits invalid retry delays (%s)",
    value => {
      expect(new ProviderRequestError("failed", value).retryAfterMs).toBeUndefined();
    },
  );
});
