import { describe, expect, it } from "vitest";
import { canDiscoverVirtualLabActivity, validateVirtualLabActivity } from "./contracts";
import { resolvePublishedVirtualLabActivity } from "./server-catalog";

const publishedActivities: Array<[string, number]> = [
  ["biology.osmosis.potato-cylinders", 1],
  ["chemistry.titration.hcl-naoh", 1],
  ["physics.simple-pendulum", 1],
];

describe("published Virtual Lab activity catalogue", () => {
  it.each(publishedActivities)("serves a valid reviewed activity: %s v%s", (id, version) => {
    const activity = resolvePublishedVirtualLabActivity(id, version);
    expect(activity).not.toBeNull();
    expect(validateVirtualLabActivity(activity)).toEqual([]);
    expect(canDiscoverVirtualLabActivity(activity)).toBe(true);
  });

  it("does not resolve unknown activities or unreviewed versions", () => {
    expect(resolvePublishedVirtualLabActivity("biology.unknown", 1)).toBeNull();
    expect(resolvePublishedVirtualLabActivity("biology.osmosis.potato-cylinders", 2)).toBeNull();
    expect(resolvePublishedVirtualLabActivity("chemistry.titration.hcl-naoh", 0)).toBeNull();
  });

  it("marks model-based experiments as simulations, not physical competence", () => {
    const titration = resolvePublishedVirtualLabActivity("chemistry.titration.hcl-naoh", 1);
    const pendulum = resolvePublishedVirtualLabActivity("physics.simple-pendulum", 1);
    expect(titration?.simulation?.limitations.join(" ")).toContain("not physical practical evidence");
    expect(pendulum?.simulation?.limitations.join(" ")).toContain("not sensor data");
  });
});
