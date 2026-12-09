import { describe, expect, it } from "vitest";
import type { AcademicExperience } from "@/lib/academic/experience";
import { getExperienceNavGroups } from "@/lib/navigation";

const schoolExperience = {
  family: "school",
  allowedRoutes: ["/dashboard", "/learn", "/comp-lab", "/exam-sim"],
} as unknown as AcademicExperience;

function hrefs(groups: ReturnType<typeof getExperienceNavGroups>) {
  return groups.flatMap((group) => group.items.map((item) => item.href));
}

describe("subject-aware Code Lab navigation", () => {
  it("hides Code Lab when the learner has no computing subject", () => {
    const groups = getExperienceNavGroups(
      schoolExperience,
      [],
      ["Mathematics", "Physics", "Chemistry"],
    );

    expect(hrefs(groups)).not.toContain("/comp-lab");
  });

  it("shows Code Lab when Computer Science is selected in the profile", () => {
    const groups = getExperienceNavGroups(
      schoolExperience,
      [],
      ["Mathematics", "Computer Science", "Physics"],
    );

    expect(hrefs(groups)).toContain("/comp-lab");
  });

  it("recognizes Computing Studies in curriculum metadata", () => {
    const groups = getExperienceNavGroups(
      schoolExperience,
      [{ subject_name: "Computing Studies" }],
      ["Mathematics", "Physics"],
    );

    expect(hrefs(groups)).toContain("/comp-lab");
  });

  it("does not show Code Lab when subject metadata is missing", () => {
    const groups = getExperienceNavGroups(schoolExperience, undefined, undefined);

    expect(hrefs(groups)).not.toContain("/comp-lab");
  });
});


describe("Comp Lab visibility across learner experiences", () => {
  it("keeps Comp Lab available to a primary learner who studies computing", () => {
    const primaryExperience = {
      family: "foundation",
      allowedRoutes: ["/dashboard", "/learn", "/settings"],
    } as unknown as AcademicExperience;

    expect(
      hrefs(getExperienceNavGroups(primaryExperience, [], ["Computer Science"])),
    ).toContain("/comp-lab");
  });

  it("recognizes board-prefixed and syllabus-coded Computer Science labels", () => {
    expect(
      hrefs(getExperienceNavGroups(schoolExperience, [], ["9618 Computer Science"])),
    ).toContain("/comp-lab");

    expect(
      hrefs(getExperienceNavGroups(schoolExperience, [], ["Computer Science 0478"])),
    ).toContain("/comp-lab");
  });

  it("recognizes a syllabus code supplied as structured metadata", () => {
    expect(
      hrefs(
        getExperienceNavGroups(
          schoolExperience,
          [{ subject_name: "Computer Science", syllabus_code: "9618" }],
          [],
        ),
      ),
    ).toContain("/comp-lab");
  });

  it("recognizes a syllabus code when it is the only saved subject value", () => {
    expect(
      hrefs(getExperienceNavGroups(schoolExperience, [], ["9618"])),
    ).toContain("/comp-lab");

    expect(
      hrefs(
        getExperienceNavGroups(
          schoolExperience,
          [{ subject_code: "4021" }],
          [],
        ),
      ),
    ).toContain("/comp-lab");
  });
});

describe("teacher tutorials navigation", () => {
  it("lights up Tutorials, not Learn, on tutorial pages, and still lights up Learn elsewhere", async () => {
    const { isRouteActive, NAV_ITEMS } = await import("./navigation");
    expect(isRouteActive("/learn/tutorials", NAV_ITEMS.teacherTutorials.href)).toBe(true);
    expect(isRouteActive("/learn/tutorials/abc", NAV_ITEMS.teacherTutorials.href)).toBe(true);
    expect(isRouteActive("/learn/tutorials", NAV_ITEMS.learn.href)).toBe(false);
    expect(isRouteActive("/learn/tutorials/abc", NAV_ITEMS.learn.href)).toBe(false);
    expect(isRouteActive("/learn", NAV_ITEMS.learn.href)).toBe(true);
    expect(isRouteActive("/learn/some-lesson-id", NAV_ITEMS.learn.href)).toBe(true);
  });

  it("actually appears for school learners (every school stage), using the real experience definitions", async () => {
    const { getAcademicExperience } = await import("@/lib/academic/experience");
    for (const stage of ["lower-secondary", "upper-secondary", "a-level"]) {
      const groups = getExperienceNavGroups(getAcademicExperience(stage), [], ["Biology"]);
      expect(hrefs(groups), stage).toContain("/learn/tutorials");
    }
  });

  it("stays out of the nav for young learners, where tutorials are not offered", async () => {
    const { getAcademicExperience } = await import("@/lib/academic/experience");
    for (const stage of ["early-childhood", "primary"]) {
      expect(hrefs(getExperienceNavGroups(getAcademicExperience(stage), [], [])), stage).not.toContain("/learn/tutorials");
    }
  });
});


describe("Cortex Verify navigation identity", () => {
  it("exposes one canonical Verify destination", async () => {
    const { NAV_ITEMS, SIDEBAR_GROUPS, BOTTOM_MORE } = await import("./navigation");
    expect(NAV_ITEMS.verify.href).toBe("/cortex-verify");
    expect(NAV_ITEMS.verify.label).toBe("Cortex Verify");
    expect("mathChecker" in NAV_ITEMS).toBe(false);
    expect("workmate" in NAV_ITEMS).toBe(false);
    const allItems = [
      ...SIDEBAR_GROUPS.flatMap((group) => group.items),
      ...BOTTOM_MORE,
    ];
    expect(allItems.filter((item) => item.href === "/cortex-verify").length).toBeGreaterThan(0);
    expect(allItems.some((item) => item.href === "/workmate")).toBe(false);
  });
});
