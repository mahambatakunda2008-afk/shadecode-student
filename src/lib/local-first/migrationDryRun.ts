/**
 * Count-only migration dry-run planner.
 *
 * This module never reads storage or moves records. Callers must obtain source
 * and destination counts through their own owner-scoped repositories and must
 * explicitly attest that the source owner maps to the destination workspace.
 * Equal counts are not payload parity; they only permit the next inspection step.
 */

export type MigrationDomain =
  | "lesson-notes"
  | "lesson-progress"
  | "quiz-attempts"
  | "tasks"
  | "subjects"
  | "generic-local-first";

export type MigrationDryRunStatus =
  | "blocked-owner-unverified"
  | "blocked-sync-state"
  | "count-mismatch"
  | "counts-match-payload-unverified";

export interface MigrationDomainCounts {
  source: number;
  destination: number;
}

export interface MigrationDryRunInput {
  ownerMappingVerified: boolean;
  pendingOperations: number;
  conflicts: number;
  domains: Partial<Record<MigrationDomain, MigrationDomainCounts>>;
}

export interface MigrationDomainResult extends MigrationDomainCounts {
  domain: MigrationDomain;
  difference: number;
  status: MigrationDryRunStatus;
  nextStep: string;
}

export interface MigrationDryRunReport {
  generatedAt: number;
  mode: "read-only-counts-only";
  ownerMappingVerified: boolean;
  pendingOperations: number;
  conflicts: number;
  migrationAllowed: false;
  domains: MigrationDomainResult[];
  warnings: string[];
}

const DOMAIN_ORDER: MigrationDomain[] = [
  "lesson-notes",
  "lesson-progress",
  "quiz-attempts",
  "tasks",
  "subjects",
  "generic-local-first",
];

export function createMigrationDryRunReport(
  input: MigrationDryRunInput,
  generatedAt = Date.now(),
): MigrationDryRunReport {
  const pendingOperations = Math.max(0, Math.trunc(input.pendingOperations));
  const conflicts = Math.max(0, Math.trunc(input.conflicts));
  const syncBlocked = pendingOperations > 0 || conflicts > 0;

  const domains = DOMAIN_ORDER.flatMap((domain): MigrationDomainResult[] => {
    const counts = input.domains[domain];
    if (!counts) return [];
    const source = Math.max(0, Math.trunc(counts.source));
    const destination = Math.max(0, Math.trunc(counts.destination));
    const difference = destination - source;
    let status: MigrationDryRunStatus;
    let nextStep: string;

    if (!input.ownerMappingVerified) {
      status = "blocked-owner-unverified";
      nextStep = "Verify the source account-to-workspace mapping; do not infer it from IDs.";
    } else if (syncBlocked) {
      status = "blocked-sync-state";
      nextStep = "Reconcile pending operations and conflicts before comparing or importing this domain.";
    } else if (difference !== 0) {
      status = "count-mismatch";
      nextStep = "Inspect missing and extra record identities, then compare fields without writing.";
    } else {
      status = "counts-match-payload-unverified";
      nextStep = "Compare stable record IDs and approved fields; matching counts alone are not parity.";
    }

    return [{ domain, source, destination, difference, status, nextStep }];
  });

  const warnings = [
    "This report compares counts only. It does not prove record ownership or field-level parity.",
    "No records are read, copied, rewritten, marked migrated, or deleted by this planner.",
    "A matching count is not permission to migrate. Require identity and payload comparison plus a tested backup and rollback.",
  ];
  if (!input.ownerMappingVerified) warnings.unshift("Owner mapping is unverified; all domains are blocked.");
  if (syncBlocked) warnings.unshift("Pending operations or conflicts exist; sync state must be reconciled first.");

  return {
    generatedAt,
    mode: "read-only-counts-only",
    ownerMappingVerified: input.ownerMappingVerified,
    pendingOperations,
    conflicts,
    migrationAllowed: false,
    domains,
    warnings,
  };
}
