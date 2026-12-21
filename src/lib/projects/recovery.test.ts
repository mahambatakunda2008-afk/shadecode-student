import { describe, expect, it } from "vitest";
import type { StudentProject } from "./types";
import { snapshotReasonLabel } from "./recoveryUi";
import { restoreProjectSnapshot, type ProjectSnapshot } from "./recovery";

describe("Project Studio recovery", () => {
  it("labels every supported snapshot reason", () => {
    expect(snapshotReasonLabel("autosave")).toBe("Autosave");
    expect(snapshotReasonLabel("manual")).toBe("Manual save");
    expect(snapshotReasonLabel("before-delete")).toBe("Before deletion");
    expect(snapshotReasonLabel("before-restore")).toBe("Before restore");
  });

  it("keeps recovery metadata explicit", () => {
    const project = { id: "project-test", title: "Test", evidence: [] } as unknown as StudentProject;
    expect({ projectId: project.id, reason: "before-delete" as const }).toEqual({ projectId: "project-test", reason: "before-delete" });
  });
  it("refuses to restore a recovery snapshot under another account", async () => {
    const project = { id: "project-test", ownerUserId: "user-a" } as StudentProject;
    const snapshot = { id: "snapshot-a", projectId: "project-test", ownerUserId: "user-a", project, reason: "manual", createdAt: 1 } as ProjectSnapshot;
    await expect(restoreProjectSnapshot(snapshot, "user-b")).rejects.toThrow("Recovery snapshot belongs to a different account");
    await expect(restoreProjectSnapshot(snapshot, "user-a")).resolves.toEqual(project);
  });
});
