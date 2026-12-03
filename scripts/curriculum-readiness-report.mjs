import { createClient } from "@supabase/supabase-js";
import { evaluateCurriculumReadiness } from "../src/lib/curriculum/readiness-gate.ts";

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(2);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function readTable(table, columns = "*") {
  // PostgREST commonly caps a response at 1,000 rows. Read stable, bounded pages
  // so readiness totals never silently omit objectives or evidence rows.
  const pageSize = 500;
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`Read ${table} (offset ${offset}): ${error.message}`);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

const [versions, documents, coverage, objectives, sources, knowledge] = await Promise.all([
  readTable("curriculum_versions"),
  readTable("curriculum_documents"),
  readTable("curriculum_coverage_checks"),
  readTable("curriculum_objectives"),
  readTable("curriculum_sources"),
  readTable("curriculum_knowledge"),
]);

const documentsById = new Map(documents.map((row) => [row.id, row]));
const sourcesById = new Map(sources.map((row) => [row.id, row]));
const coverageByVersion = new Map();
for (const row of coverage) {
  const list = coverageByVersion.get(row.curriculum_version_id) ?? [];
  list.push(row);
  coverageByVersion.set(row.curriculum_version_id, list);
}
const objectivesByVersion = new Map();
for (const row of objectives) {
  const summary = objectivesByVersion.get(row.curriculum_version_id) ?? { total: 0, verified: 0 };
  summary.total += 1;
  if (row.status === "verified") summary.verified += 1;
  objectivesByVersion.set(row.curriculum_version_id, summary);
}

const knowledgeByVersion = new Map();
for (const row of knowledge) {
  if (row.status === "archived") continue;
  const summary = knowledgeByVersion.get(row.curriculum_version_id) ?? { total: 0, verified: 0, kinds: new Set() };
  summary.total += 1;
  if (row.status === "verified" && row.provenance?.mappingStatus === "verified") {
    summary.verified += 1;
    summary.kinds.add(row.kind);
  }
  knowledgeByVersion.set(row.curriculum_version_id, summary);
}

const results = versions.map((version) => {
  const document = documentsById.get(version.source_document_id) ?? null;
  const source = document ? sourcesById.get(document.source_id) ?? null : null;
  const coverageChecks = coverageByVersion.get(version.id) ?? [];
  const objectiveSummary = objectivesByVersion.get(version.id) ?? { total: 0, verified: 0 };
  const knowledgeSummary = knowledgeByVersion.get(version.id) ?? { total: 0, verified: 0, kinds: new Set() };
  const readiness = evaluateCurriculumReadiness({
    versionStatus: version.status,
    sourceDocumentId: version.source_document_id,
    document: document ? {
      url: document.url,
      contentHash: document.content_hash,
      contentCharacters: document.content_characters,
      extractedText: document.extracted_text,
      extractionStatus: document.extraction_status,
      status: document.status,
    } : null,
    coverageChecks,
    expectedCoverageDimensions: Number.isInteger(version.provenance?.coveragePolicy?.expectedDimensions)
      && version.provenance.coveragePolicy.expectedDimensions > 0
      ? version.provenance.coveragePolicy.expectedDimensions
      : 29,
    objectiveCount: objectiveSummary.total,
    verifiedObjectiveCount: objectiveSummary.verified,
    knowledgeCount: knowledgeSummary.total,
    verifiedKnowledgeCount: knowledgeSummary.verified,
    knowledgeKinds: [...knowledgeSummary.kinds],
    provenance: version.provenance ?? {},
  });
  return {
    board: version.board_id,
    qualification: version.qualification_id,
    subject: version.subject_id,
    syllabusId: version.syllabus_id,
    syllabusVersion: version.syllabus_version,
    storedStatus: version.status,
    expectedCoverageDimensions: Number.isInteger(version.provenance?.coveragePolicy?.expectedDimensions)
      && version.provenance.coveragePolicy.expectedDimensions > 0
      ? version.provenance.coveragePolicy.expectedDimensions
      : 29,
    sourceUrl: document?.url ?? source?.url ?? null,
    sourceAuthority: source?.authority ?? null,
    sourceAutoPromote: source?.auto_promote ?? null,
    documentStatus: document?.status ?? null,
    extractionStatus: document?.extraction_status ?? null,
    ...readiness,
  };
}).sort((a, b) => `${a.board}/${a.syllabusId}/${a.syllabusVersion}`.localeCompare(`${b.board}/${b.syllabusId}/${b.syllabusVersion}`));

const report = {
  generatedAt: new Date().toISOString(),
  mode: "read-only",
  disclaimer: "This report reads existing rows only. It does not update curriculum statuses, promote versions, or prove syllabus correctness.",
  totals: {
    versions: results.length,
    ready: results.filter((row) => row.ready).length,
    blocked: results.filter((row) => !row.ready).length,
    documentsWithoutText: documents.filter((row) => !row.extracted_text?.trim()).length,
    knowledgeRecords: knowledge.filter((row) => row.status !== "archived").length,
    archivedKnowledgeRecords: knowledge.filter((row) => row.status === "archived").length,
    verifiedKnowledgeRecords: knowledge.filter((row) => row.status === "verified" && row.provenance?.mappingStatus === "verified").length,
    sourcesWithAutoPromote: sources.filter((row) => row.auto_promote === true).length,
  },
  versions: results,
};

console.log(JSON.stringify(report, null, 2));
if (process.argv.includes("--fail-on-blockers") && report.totals.blocked > 0) process.exitCode = 1;
