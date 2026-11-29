import { describe, expect, it } from "vitest";
import { resolvePublishedVirtualLabActivity } from "./server-catalog";

describe("trusted Virtual Lab server catalogue", () => {
  it("fails closed for activities that have not passed publication review", () => {
    expect(resolvePublishedVirtualLabActivity("biology-osmosis", 1)).toBeNull();
    expect(resolvePublishedVirtualLabActivity("cambridge-9700-practical-practice-2028-2030", 1)).toBeNull();
  });
});
