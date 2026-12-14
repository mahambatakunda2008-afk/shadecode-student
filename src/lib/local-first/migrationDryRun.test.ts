import { describe, expect, it } from "vitest";
import { createMigrationDryRunReport } from "./migrationDryRun";

describe("createMigrationDryRunReport", () => {
  it("blocks every domain until the source owner mapping is verified", () => {
    const report = createMigrationDryRunReport({
      ownerMappingVerified: false,
      pendingOperations: 0,
      conflicts: 0,
      domains: { "lesson-notes": { source: 3, destination: 3 } },
    }, 123);

    expect(report.generatedAt).toBe(123);
    expect(report.migrationAllowed).toBe(false);
    expect(report.domains[0].status).toBe("blocked-owner-unverified");
  });

  it("blocks count comparisons while operations or conflicts remain", () => {
    const report = createMigrationDryRunReport({
      ownerMappingVerified: true,
      pendingOperations: 1,
      conflicts: 0,
      domains: { "lesson-progress": { source: 4, destination: 4 } },
    });

    expect(report.domains[0].status).toBe("blocked-sync-state");
    expect(report.warnings.some((warning) => warning.includes("Pending operations"))).toBe(true);
  });

  it("does not mistake matching counts for payload parity", () => {
    const report = createMigrationDryRunReport({
      ownerMappingVerified: true,
      pendingOperations: 0,
      conflicts: 0,
      domains: { "lesson-notes": { source: 7, destination: 7 } },
    });

    expect(report.domains[0].status).toBe("counts-match-payload-unverified");
    expect(report.domains[0].nextStep).toContain("matching counts alone are not parity");
    expect(report.migrationAllowed).toBe(false);
  });

  it("reports count mismatches and their direction", () => {
    const report = createMigrationDryRunReport({
      ownerMappingVerified: true,
      pendingOperations: 0,
      conflicts: 0,
      domains: {
        tasks: { source: 8, destination: 6 },
        subjects: { source: 2, destination: 3 },
      },
    });

    expect(report.domains.map(({ domain, difference, status }) => ({ domain, difference, status }))).toEqual([
      { domain: "tasks", difference: -2, status: "count-mismatch" },
      { domain: "subjects", difference: 1, status: "count-mismatch" },
    ]);
  });

  it("clamps invalid negative counts to zero and omits absent domains", () => {
    const report = createMigrationDryRunReport({
      ownerMappingVerified: true,
      pendingOperations: -2,
      conflicts: 0,
      domains: { tasks: { source: -1, destination: 0 } },
    });

    expect(report.pendingOperations).toBe(0);
    expect(report.domains).toHaveLength(1);
    expect(report.domains[0].source).toBe(0);
    expect(report.domains[0].status).toBe("counts-match-payload-unverified");
  });
});
