import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { fetchAndExtractCurriculumDocument } from "../src/lib/curriculum/document-fetcher.ts";
import { ingestExtractedCurriculum } from "../src/lib/curriculum/ingestion.ts";

const sourceId = process.argv[2];
if (!sourceId) throw new Error("Usage: npm run ingest:official -- <curriculum-source-id>");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.CURRICULUM_INGESTION_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and CURRICULUM_INGESTION_KEY are required.");
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: source, error: sourceError } = await db.from("curriculum_sources").select("*").eq("id", sourceId).single();
if (sourceError || !source) throw new Error(`Curriculum source not found: ${sourceError?.message ?? sourceId}`);
if (!source.active || source.kind !== "pdf" || !source.extract_text) throw new Error("Source is not an active extractable PDF source.");
const { data: version, error: versionError } = await db.from("curriculum_versions").select("id, board_id, qualification_id, syllabus_id, syllabus_version, subject_id, status, document_hash").eq("board_id", source.board_id).eq("syllabus_id", source.syllabus_id).eq("syllabus_version", source.syllabus_version).eq("subject_id", source.subject_id).maybeSingle();
if (versionError || !version) throw new Error(`Curriculum version not found: ${versionError?.message ?? source.syllabus_id}`);
const domains = Array.isArray(source.allowed_domains) && source.allowed_domains.length ? source.allowed_domains : [new URL(source.url).hostname];
const fetched = await fetchAndExtractCurriculumDocument(source.url, domains);
const { count } = await db.from("curriculum_objectives").select("id", { count: "exact", head: true }).eq("curriculum_version_id", version.id).eq("status", "verified");
const result = ingestExtractedCurriculum({ authority: source.authority, sourceUrl: source.url, sourceDocument: source.id }, fetched.text, { pageCount: fetched.pageCount, verifiedObjectiveCount: count ?? 0 });
const now = new Date().toISOString();
const { data: existingDocument, error: existingDocumentError } = await db
  .from("curriculum_documents")
  .select("id, status, first_seen_at, content_hash")
  .eq("url", source.url)
  .maybeSingle();
if (existingDocumentError) throw new Error(`Existing document lookup failed: ${existingDocumentError.message}`);
const { data: document, error: documentError } = await db.from("curriculum_documents").upsert({ source_id: source.id, url: source.url, title: `${source.authority} ${source.syllabus_id} ${source.syllabus_version}`, content_hash: fetched.contentHash, content_characters: fetched.text.length, extracted_text: fetched.text, status: existingDocument?.content_hash === fetched.contentHash ? (existingDocument.status ?? "draft") : "draft", first_seen_at: existingDocument?.first_seen_at ?? now, last_seen_at: now, updated_at: now, page_count: fetched.pageCount ?? null, structure: { sections: result.extraction.sections }, extraction_engine: fetched.extractionEngine, extraction_version: fetched.extractionVersion, extraction_status: "text_only" }, { onConflict: "url" }).select("id").single();
if (documentError || !document) throw new Error(`Document persistence failed: ${documentError?.message}`);
// Refresh source metadata without downgrading an already-approved curriculum version.
const { error: versionUpdateError } = await db.from("curriculum_versions").update({ source_document_id: document.id, document_hash: fetched.contentHash, status: version.document_hash === fetched.contentHash ? version.status : "draft", updated_at: now }).eq("id", version.id);
if (versionUpdateError) throw new Error(`Curriculum version update failed: ${versionUpdateError.message}`);
const { error: sourceUpdateError } = await db.from("curriculum_sources").update({ last_checked_at: now, last_status: "ok", updated_at: now }).eq("id", source.id);
if (sourceUpdateError) throw new Error(`Curriculum source update failed: ${sourceUpdateError.message}`);
const { data: objectiveRows, error: objectiveRowsError } = await db
  .from("curriculum_objectives")
  .select("objective_key, title, description, status, provenance")
  .eq("curriculum_version_id", version.id);
if (objectiveRowsError) throw new Error(`Objective locator lookup failed: ${objectiveRowsError.message}`);
// Bind draft objective locators to the exact fetched PDF revision. Do not
// rewrite verified records: a changed source requires a fresh human review.
for (const objective of objectiveRows ?? []) {
  const provenance = objective.provenance && typeof objective.provenance === "object" ? objective.provenance : {};
  if (objective.status !== "draft"
    || provenance.sourceSyllabus !== version.syllabus_id
    || provenance.sourceVersion !== version.syllabus_version
    || provenance.sourceDocument !== source.id) continue;
  if (provenance.documentHash === fetched.contentHash) continue;
  const { error: objectiveHashError } = await db.from("curriculum_objectives")
    .update({ provenance: { ...provenance, documentHash: fetched.contentHash } })
    .eq("curriculum_version_id", version.id)
    .eq("objective_key", objective.objective_key)
    .eq("status", "draft");
  if (objectiveHashError) throw new Error(`Objective revision binding failed for ${objective.objective_key}: ${objectiveHashError.message}`);
}
const objectiveKeysByPage = new Map();
const objectiveKeysBySection = new Map();
for (const objective of objectiveRows ?? []) {
  if (objective.provenance?.mappingStatus !== "section-linked") continue;
  const page = Number(objective.provenance?.sourcePage);
  if (Number.isInteger(page)) {
    const pageKeys = objectiveKeysByPage.get(page) ?? [];
    pageKeys.push(objective.objective_key);
    objectiveKeysByPage.set(page, pageKeys);
  }
  const section = objective.provenance?.sourceSection;
  if (typeof section === "string" && /^\d{1,2}\.\d{1,2}$/.test(section)) {
    const sectionKeys = objectiveKeysBySection.get(section) ?? [];
    sectionKeys.push(objective.objective_key);
    objectiveKeysBySection.set(section, sectionKeys);
  }
}
const knowledge = result.knowledge.map((item) => {
  const pageMatch = item.provenance?.sectionOrPage?.match(/page\s+(\d+)/i);
  const pdfPage = pageMatch ? Number(pageMatch[1]) : null;
  const sourcePage = Number.isInteger(item.provenance?.sourcePage) ? item.provenance.sourcePage : null;
  const sourceSection = typeof item.provenance?.sourceSection === "string" ? item.provenance.sourceSection : null;
  const sectionKeys = sourceSection ? (objectiveKeysBySection.get(sourceSection) ?? []) : [];
  const mappedObjectiveKeys = (sectionKeys.length ? sectionKeys : sourcePage === null ? [] : (objectiveKeysByPage.get(sourcePage) ?? [])).sort();
  const mappingMethod = sectionKeys.length ? "exact syllabus-section match to objective source locators" : "printed source-page match to objective source locators";
  return {
    curriculum_version_id: version.id,
    source_document_id: document.id,
    board_id: version.board_id,
    qualification_id: version.qualification_id,
    level: source.level ?? "unknown",
    syllabus_id: version.syllabus_id,
    syllabus_version: version.syllabus_version,
    subject_id: version.subject_id,
    kind: item.kind,
    knowledge_key: item.knowledgeKey,
    title: item.title,
    content: item.content,
    topic_key: item.topicKey ?? null,
    objective_keys: mappedObjectiveKeys,
    status: "draft",
    provenance: {
      ...item.provenance,
      // The fetcher hash is the canonical hash persisted on the document/version.
      // The extraction parser's internal hash may use a different serialization.
      documentHash: fetched.contentHash,
      ...(pdfPage !== null ? { pdfPage } : {}),
      ...(sourcePage !== null ? { sourcePage, locatorStatus: "printed_page_header_locator" } : {}),
      mappingStatus: mappedObjectiveKeys.length ? (sectionKeys.length ? "section-linked" : "page-linked") : "pending",
      ...(mappedObjectiveKeys.length ? { objectiveMapping: {
        method: mappingMethod,
        objectiveCount: mappedObjectiveKeys.length,
        reviewStatus: "pending_semantic_review",
      } } : {}),
    },
    metadata: {
      ...item.metadata,
      ...(pdfPage !== null ? { pdfPage } : {}),
      ...(sourcePage !== null ? { sourcePage } : {}),
      documentHash: fetched.contentHash,
    },
  };
});
const objectiveKnowledge = (objectiveRows ?? [])
  .filter((objective) =>
    typeof objective.provenance?.sourceSection === "string"
    && /^\d{1,2}\.\d{1,2}$/.test(objective.provenance.sourceSection)
    && objective.provenance?.mappingStatus === "section-linked"
    && typeof objective.description === "string"
    && objective.description.trim().length > 0
  )
  .map((objective) => {
    const requirementKind = objective.provenance?.requirementKind ?? "understanding";
    const kind = requirementKind === "skill" || requirementKind === "application"
      ? "skill"
      : requirementKind === "assessment_requirement" ? "assessment_requirement" : "topic";
    return {
      curriculum_version_id: version.id,
      source_document_id: document.id,
      board_id: version.board_id,
      qualification_id: version.qualification_id,
      level: source.level ?? "unknown",
      syllabus_id: version.syllabus_id,
      syllabus_version: version.syllabus_version,
      subject_id: version.subject_id,
      kind,
      knowledge_key: `objective:${objective.objective_key}`,
      title: objective.title ?? objective.objective_key,
      content: objective.description,
      topic_key: objective.provenance.sourceSection,
      objective_keys: [objective.objective_key],
      status: "draft",
      provenance: {
        authority: source.authority,
        sourceDocument: source.id,
        sourceUrl: source.url,
        documentHash: fetched.contentHash,
        sourcePage: Number(objective.provenance.sourcePage),
        sourceSection: objective.provenance.sourceSection,
        sourceObjectiveKey: objective.objective_key,
        requirementKind,
        mappingStatus: "section-linked",
        objectiveMapping: {
          method: "objective requirement promoted into its own knowledge record",
          reviewStatus: "pending_semantic_review",
        },
      },
      metadata: {
        documentHash: fetched.contentHash,
        extractionGranularity: "objective_requirement",
        requirementKind,
      },
    };
  });
const assessmentPages = result.extraction.sections.filter((section) => section.printedPage !== undefined);
const pageText = (printedPage) => assessmentPages
  .filter((section) => section.printedPage === printedPage)
  .map((section) => section.text)
  .join("\\n\\n");
const pageTextRange = (printedPages) => printedPages.map(pageText).filter(Boolean).join("\\n\\n");
const extractBetween = (text, startMarker, endMarker) => {
  const startIndex = text.indexOf(startMarker);
  if (startIndex < 0) return "";
  const endIndex = endMarker ? text.indexOf(endMarker, startIndex + startMarker.length) : -1;
  return text.slice(startIndex, endIndex < 0 ? undefined : endIndex).trim();
};
const assessmentDefinitions = [
  { key: "assessment:paper-structure", title: "Assessment structure and paper weightings", printedPages: [11], section: "Assessment overview", kind: "assessment_requirement" },
  { key: "assessment:routes", title: "AS and A Level assessment routes", printedPages: [12], section: "Assessment routes", kind: "assessment_requirement" },
  { key: "assessment:objective-weightings", title: "Assessment objective weightings", printedPages: [13], section: "Assessment objectives", kind: "assessment_requirement" },
  { key: "assessment:details-and-paper-4", title: "Written papers and practical examination requirements", printedPages: [40], section: "Details of the assessment", kind: "assessment_requirement" },
  { key: "assessment:command-words", title: "Assessment command words and meanings", printedPages: [41, 42], section: "Command words", kind: "assessment_requirement" },
  { key: "assessment:grade-reporting", title: "Grade scales, grading and reporting", printedPages: [46], section: "Grading and reporting", kind: "assessment_requirement" },
  { key: "constraint:no-coursework-project-component", title: "Assessment component structure and absence of a listed coursework project", printedPages: [40], section: "Details of the assessment", kind: "constraint", select: (text) => extractBetween(text, "The AS Level will be assessed through two external written papers.", "Submission of Paper 4 Practical") },
  { key: "competency:key-concepts", title: "Computer Science key concepts and associated competencies", printedPages: [5], section: "Key concepts", kind: "competency" },
  { key: "competency:course-aims", title: "Course aims and intended learner competencies", printedPages: [8], section: "Aims", kind: "competency" },
  { key: "resource:teacher-support-materials", title: "Official teaching, specimen assessment and past-paper resources", printedPages: [7], section: "Supporting teachers", kind: "resource" },
  { key: "guidance:equipment-and-facilities", title: "Computer equipment, facilities and language requirements", printedPages: [39], section: "Teacher guidance", kind: "guidance", select: (text) => extractBetween(text, "Equipment and facilities", "Books") },
  { key: "practical:programming-practice", title: "Practical programming skills and problem-solving practice", printedPages: [39], section: "Practical skills", kind: "practical_activity", select: (text) => extractBetween(text, "Practical skills", "Faculty feedback") },
  { key: "constraint:paper-2-no-code", title: "Paper 2 programming assessment does not require candidates to write code", printedPages: [40], section: "Paper 2 Fundamental Problem-solving and Programming Skills", kind: "constraint", select: (text) => extractBetween(text, "Paper 2 Fundamental Problem-solving and Programming Skills", "The A Level will be examined") },
  { key: "constraint:paper-4-scope-exclusions", title: "Paper 4 practical programming scope exclusions", printedPages: [40], section: "Paper 4 Practical", kind: "constraint", select: (text) => extractBetween(text, "Paper 4 Practical will assess", "Centres must ensure") },
  { key: "constraint:paper-4-secure-environment", title: "Paper 4 secure examination environment", printedPages: [40], section: "Paper 4 Practical", kind: "constraint", select: (text) => extractBetween(text, "Centres must ensure", "The source files given") },
  { key: "assessment:paper-4-evidence-submission", title: "Paper 4 evidence document and submission requirements", printedPages: [40], section: "Submission of Paper 4 Practical", kind: "assessment_requirement", select: (text) => extractBetween(text, "Submission of Paper 4 Practical", undefined) },
  { key: "prerequisite:previous-study-and-guided-hours", title: "Recommended previous study and guided learning hours", printedPages: [43], section: "Before you start", kind: "prerequisite", select: (text) => extractBetween(text, "Before you start", "Availability and timetables") },
  { key: "change-history:2027-2029-version-3", title: "2027–2029 syllabus version history", printedPages: [48], section: "Changes to this syllabus", kind: "note", select: (text) => extractBetween(text, "Changes to this syllabus for 2027, 2028 and 2029", undefined) },

  { key: "paper_component:paper-1", paperComponentId: "P1", title: "Paper 1: Theory Fundamentals", printedPages: [11], section: "Assessment overview", kind: "paper_component", select: () => "Paper 1 assesses syllabus sections 1 to 8. It is a written paper, externally assessed, and candidates answer all questions. Duration: 1 hour 30 minutes. Total: 75 marks. Weighting: 50% of AS Level and 25% of A Level. Component assessment objectives: AO1 60%, AO2 40%, AO3 0%." },
  { key: "paper_component:paper-2", paperComponentId: "P2", title: "Paper 2: Fundamental Problem-solving and Programming Skills", printedPages: [11, 40], section: "Assessment overview; Details of the assessment", kind: "paper_component", select: () => "Paper 2 assesses syllabus sections 9 to 12. It is a written paper, externally assessed, and candidates answer all questions in pseudocode. Candidates are not required to write programming code and are provided with an insert containing pseudocode built-in functions and operators. Duration: 2 hours. Total: 75 marks. Weighting: 50% of AS Level and 25% of A Level. Component assessment objectives: AO1 0%, AO2 40%, AO3 60%." },
  { key: "paper_component:paper-3", paperComponentId: "P3", title: "Paper 3: Advanced Theory", printedPages: [11], section: "Assessment overview", kind: "paper_component", select: () => "Paper 3 assesses syllabus sections 13 to 20. It is a written paper, externally assessed, and candidates answer all questions. Duration: 1 hour 30 minutes. Total: 75 marks. Weighting: 25% of A Level. Component assessment objectives: AO1 60%, AO2 40%, AO3 0%." },
  { key: "paper_component:paper-4", paperComponentId: "P4", title: "Paper 4: Practical", printedPages: [11, 39, 40], section: "Assessment overview; Equipment and facilities; Details of the assessment; Submission of Paper 4 Practical", kind: "paper_component", select: () => "Paper 4 is a practical programming paper carried out on a computer. It assesses practical application of syllabus sections 19 to 20, except low-level and declarative programming. Tasks are based around a small number of scenarios and assess candidates' ability to write programs or program elements to solve tasks. Practical scope map: section 19.1 algorithm implementation (linear and binary search, insertion and bubble sort, and specified ADT operations); graph ADT code is not required. Section 19.2 recursive algorithms. Section 20.1 imperative/procedural programming and object-oriented programming, including class design and code. Section 20.2 file processing and exception-handling code. Excluded practical programming scope: low-level code and declarative facts/rules/goal code. This scope map does not assign marks or predict task distribution. Duration: 2 hours 30 minutes. Total: 75 marks. Weighting: 25% of A Level. Centres choose a high-level programming language from Java (console mode), Visual Basic (console mode), or Python (console mode). Candidates must use centre computers without internet or email access; supplied source files will not contain binary files. Candidates must save program listings or screenshots of results in the Cambridge evidence document at each assessment stage and save work regularly. Work without evidence in that document receives no marks." },
  { key: "assessment:paper-4-programming-scope-map", title: "Paper 4 programming scope and exclusions map", printedPages: [37, 38, 40], section: "Syllabus sections 19 to 20; Paper 4 Practical", kind: "assessment_requirement", select: () => "Paper 4 assesses practical application of sections 19 to 20 except low-level and declarative programming. Eligible practical programming scope: 19.1 algorithm implementation, including linear and binary search, insertion and bubble sort; specified stack, queue, linked-list and binary-tree operations; and demonstrating how stacks, queues, linked lists, dictionaries and binary trees can be implemented from suitable built-in types or other ADTs. Graph structure code is explicitly not required. 19.2 writing and tracing recursive algorithms. 20.1 imperative/procedural code using variables, constructs, procedures and functions, plus object-oriented class design and code. 20.2 file operations (open in read, write and append modes; close; read and write records; serial, sequential and random file processing) and exception-handling code. Excluded practical programming scope: low-level instructions/addressing-mode code and declarative programming using facts, rules and goals. This map describes syllabus scope only; it does not assert a question-by-question distribution or mark allocation." },
];
const supplementalKnowledge = assessmentDefinitions.flatMap((definition) => {
  const sourceText = pageTextRange(definition.printedPages);
  const content = definition.select ? definition.select(sourceText) : sourceText;
  if (!content?.trim()) return [];
  const firstPrintedPage = definition.printedPages[0];
  return [{
    curriculum_version_id: version.id,
    source_document_id: document.id,
    board_id: version.board_id,
    qualification_id: version.qualification_id,
    level: source.level ?? "unknown",
    syllabus_id: version.syllabus_id,
    syllabus_version: version.syllabus_version,
    subject_id: version.subject_id,
    kind: definition.kind,
    paper_component_id: definition.paperComponentId ?? null,
    knowledge_key: definition.key,
    title: definition.title,
    content,
    topic_key: definition.kind === "practical_activity" ? "practical-programming" : definition.kind === "guidance" ? "teacher-guidance" : definition.kind === "prerequisite" ? "course-entry" : definition.kind === "constraint" ? "examination-conditions" : definition.kind === "note" ? "syllabus-version-history" : "assessment",
    objective_keys: [],
    status: "draft",
    provenance: {
      authority: source.authority,
      sourceDocument: source.id,
      sourceUrl: source.url,
      documentHash: fetched.contentHash,
      sourcePage: firstPrintedPage,
      pdfPage: firstPrintedPage - 1,
      sourcePages: definition.printedPages,
      pdfPages: definition.printedPages.map((page) => page - 1),
      sourceSection: definition.section,
      mappingStatus: "section-linked",
      reviewStatus: "pending_semantic_review",
    },
    metadata: {
      documentHash: fetched.contentHash,
      extractionGranularity: "assessment_evidence",
      assessmentDimension: definition.section,
    },
  }];
});
// The version-history supplemental record is the canonical, explicitly
// labelled extraction for printed page 48. Suppress the duplicate whole-page
// fallback while retaining the complete source text in the document snapshot.
const duplicatePageFallbackKeys = new Set([
  "note:page-47",
  "competency:page-4",
  "competency:page-7",
  "prerequisite:page-42",
  "assessment_requirement:page-10",
  "assessment_requirement:page-11",
  "assessment_requirement:page-12",
  "assessment_requirement:page-39",
  "assessment_requirement:page-45",
]);
const completeKnowledge = [...knowledge, ...objectiveKnowledge, ...supplementalKnowledge]
  .filter((item) => !duplicatePageFallbackKeys.has(item.knowledge_key));
// Rebuild only generated draft knowledge. Never delete or overwrite records
// that have been reviewed and promoted to verified by a curriculum editor.
const { data: existingKnowledge, error: existingKnowledgeError } = await db
  .from("curriculum_knowledge")
  .select("knowledge_key, status")
  .eq("curriculum_version_id", version.id)
  .eq("source_document_id", document.id);
if (existingKnowledgeError) throw new Error(`Existing knowledge lookup failed: ${existingKnowledgeError.message}`);
const verifiedKnowledgeKeys = new Set(
  (existingKnowledge ?? []).filter((item) => item.status === "verified").map((item) => item.knowledge_key),
);
const { error: deleteKnowledgeError } = await db
  .from("curriculum_knowledge")
  .delete()
  .eq("curriculum_version_id", version.id)
  .eq("source_document_id", document.id)
  .eq("status", "draft");
if (deleteKnowledgeError) throw new Error(`Draft knowledge cleanup failed: ${deleteKnowledgeError.message}`);
const safeKnowledge = completeKnowledge.filter((item) => !verifiedKnowledgeKeys.has(item.knowledge_key));
if (safeKnowledge.length) {
  // The database fingerprint index makes repeated/concurrent ingestion idempotent
  // for identical source-derived knowledge while preserving distinct content
  // that legitimately shares a human-readable knowledge key.
  const { error } = await db.from("curriculum_knowledge").upsert(safeKnowledge, {
    onConflict: "curriculum_version_id,source_document_id,knowledge_key,content_fingerprint,status",
    ignoreDuplicates: true,
  });
  if (error) throw new Error(`Knowledge persistence failed: ${error.message}`);
}
const documentCoverageEvidence = {
  pageCount: fetched.pageCount,
  contentCharacters: fetched.text.length,
  documentHash: fetched.contentHash,
  sourceUrl: source.url,
  extractionEngine: fetched.extractionEngine,
  extractionVersion: fetched.extractionVersion,
  extractionStatus: "text_only",
  reviewStatus: "pending_full_document_reconciliation",
};
const objectiveCoverageEvidence = {
  sourcePages: [...new Set((objectiveRows ?? [])
    .filter((objective) => objective.provenance?.mappingStatus === "section-linked")
    .map((objective) => Number(objective.provenance?.sourcePage))
    .filter((page) => Number.isInteger(page)))].sort((a, b) => a - b),
  objectiveCount: (objectiveRows ?? []).filter((objective) =>
    objective.provenance?.mappingStatus === "section-linked"
    && typeof objective.description === "string"
    && objective.description.trim().length > 0
  ).length,
  objectiveKeys: (objectiveRows ?? []).filter((objective) =>
    objective.provenance?.mappingStatus === "section-linked"
    && typeof objective.description === "string"
    && objective.description.trim().length > 0
  ).map((objective) => objective.objective_key).sort(),
  reviewStatus: "pending_semantic_review",
  totalObjectiveRecords: (objectiveRows ?? []).length,
  parentSectionGroupCount: (objectiveRows ?? []).filter((objective) =>
    objective.provenance?.mappingStatus === "parent-section-group-linked"
  ).length,
  parentSectionGroupKeys: (objectiveRows ?? [])
    .filter((objective) => objective.provenance?.mappingStatus === "parent-section-group-linked")
    .map((objective) => objective.objective_key).sort((a, b) => Number(a) - Number(b)),
  parentSourceSections: [...new Set((objectiveRows ?? [])
    .filter((objective) => objective.provenance?.mappingStatus === "parent-section-group-linked")
    .flatMap((objective) => Array.isArray(objective.provenance?.sourceSections) ? objective.provenance.sourceSections : []))].sort(),
  parentSourcePages: [...new Set((objectiveRows ?? [])
    .filter((objective) => objective.provenance?.mappingStatus === "parent-section-group-linked")
    .flatMap((objective) => Array.isArray(objective.provenance?.sourcePages) ? objective.provenance.sourcePages : [])
    .map(Number).filter(Number.isInteger))].sort((a, b) => a - b),
  parentReviewStatus: "pending_revision_reconciliation",
};
const coverageEvidence = new Map([
  ["identity", {
    boardId: version.board_id,
    qualificationId: version.qualification_id,
    level: source.level ?? "unknown",
    syllabusId: version.syllabus_id,
    syllabusVersion: version.syllabus_version,
    subjectId: version.subject_id,
    curriculumVersionId: version.id,
    reviewStatus: "pending_registry_identity_review",
  }],
  ["provenance", {
    authority: source.authority,
    sourceRegistryId: source.id,
    sourceDocumentId: document.id,
    sourceUrl: source.url,
    retrievedAt: now,
    documentHash: fetched.contentHash,
    pageCount: fetched.pageCount,
    extractionEngine: fetched.extractionEngine,
    extractionVersion: fetched.extractionVersion,
    reviewStatus: "pending_provenance_review",
  }],
  ["source", {
    sourceRegistryId: source.id,
    authority: source.authority,
    sourceUrl: source.url,
    sourceKind: source.kind,
    active: source.active,
    extractText: source.extract_text,
    allowedDomains: domains,
    configuredSyllabusVersion: source.syllabus_version,
    documentId: document.id,
    documentHash: fetched.contentHash,
    reviewStatus: "pending_source_registry_review",
  }],
  ["document", documentCoverageEvidence],
  ["objectives", { ...objectiveCoverageEvidence, evidenceScope: "section_linked_objective_inventory_requires_human_semantic_review" }],
  ["assessment_structure", { sourcePages: [11, 40], knowledgeKeys: ["assessment:paper-structure", "assessment:details-and-paper-4"], reviewStatus: "pending_semantic_review" }],
  ["assessment_weightings", { sourcePages: [13], knowledgeKeys: ["assessment:objective-weightings"], reviewStatus: "pending_semantic_review" }],
  ["assessment_objectives", { sourcePages: [13], knowledgeKeys: ["assessment:objective-weightings"], reviewStatus: "pending_semantic_review" }],
  ["paper_components", { sourcePages: [11, 40], knowledgeKeys: ["paper_component:paper-1", "paper_component:paper-2", "paper_component:paper-3", "paper_component:paper-4"], reviewStatus: "pending_semantic_review" }],
  ["examination_format", { sourcePages: [40], knowledgeKeys: ["assessment:details-and-paper-4"], reviewStatus: "pending_semantic_review" }],
  ["practical_requirements", { sourcePages: [39, 40], knowledgeKeys: ["practical:programming-practice", "assessment:paper-4-evidence-submission"], reviewStatus: "pending_semantic_review" }],
  ["competencies", { sourcePages: [4, 5, 8], knowledgeKeys: ["competency:page-3", "competency:key-concepts", "competency:course-aims"], reviewStatus: "pending_semantic_review" }],
  ["skills", {
    sourcePages: [...new Set((objectiveRows ?? [])
      .filter((objective) => ["skill", "application"].includes(objective.provenance?.requirementKind) && objective.provenance?.mappingStatus === "section-linked")
      .map((objective) => Number(objective.provenance.sourcePage))
      .filter((page) => Number.isInteger(page)))].sort((a, b) => a - b),
    objectiveKeys: (objectiveRows ?? [])
      .filter((objective) => ["skill", "application"].includes(objective.provenance?.requirementKind) && objective.provenance?.mappingStatus === "section-linked")
      .map((objective) => objective.objective_key).sort(),
    objectiveCount: (objectiveRows ?? []).filter((objective) =>
      ["skill", "application"].includes(objective.provenance?.requirementKind) && objective.provenance?.mappingStatus === "section-linked"
    ).length,
    reviewStatus: "pending_semantic_review",
  }],
  ["guidance", { sourcePages: [7, 39, 44], knowledgeKeys: ["guidance:page-6", "guidance:equipment-and-facilities", "guidance:page-43"], reviewStatus: "pending_semantic_review" }],
  ["resources", { sourcePages: [7, 39], knowledgeKeys: ["resource:teacher-support-materials", "guidance:equipment-and-facilities"], reviewStatus: "pending_semantic_review" }],
  ["past_paper_coverage", { sourcePages: [7], knowledgeKeys: ["resource:teacher-support-materials"], evidenceScope: "availability_confirmed_content_not_ingested", reviewStatus: "pending_semantic_review" }],
  ["mark_scheme_coverage", { sourcePages: [7], knowledgeKeys: ["resource:teacher-support-materials"], evidenceScope: "availability_confirmed_content_not_ingested", reviewStatus: "pending_semantic_review" }],
  ["examiner_report_coverage", { sourcePages: [7], knowledgeKeys: ["resource:teacher-support-materials"], evidenceScope: "availability_confirmed_content_not_ingested", reviewStatus: "pending_semantic_review" }],
  ["grade_threshold_coverage", { sourcePages: [46], knowledgeKeys: ["assessment:grade-reporting"], evidenceScope: "grade_scale_present_threshold_values_not_in_syllabus", reviewStatus: "pending_semantic_review" }],
  ["project_requirements", { sourcePages: [40], knowledgeKeys: ["constraint:no-coursework-project-component"], evidenceScope: "assessment_structure_lists_external_written_and_practical_papers_no_project_component", reviewStatus: "pending_semantic_review" }],
  ["prerequisites", { sourcePages: [43], knowledgeKeys: ["prerequisite:previous-study-and-guided-hours"], reviewStatus: "pending_semantic_review" }],
  ["progression", { sourcePages: [6, 47], knowledgeKeys: ["progression:page-5", "assessment_requirement:page-46"], reviewStatus: "pending_semantic_review" }],
  ["constraints", { sourcePages: [40, 45], knowledgeKeys: ["constraint:paper-2-no-code", "constraint:paper-4-scope-exclusions", "constraint:paper-4-secure-environment", "constraint:page-44"], reviewStatus: "pending_semantic_review" }],
  ["terminology", { sourcePages: [41, 42], knowledgeKeys: ["terminology:page-40", "terminology:page-41"], reviewStatus: "pending_semantic_review" }],
  ["change_history", { sourcePages: [48], knowledgeKeys: ["change-history:2027-2029-version-3"], reviewStatus: "pending_semantic_review" }],
]);
const coverage = result.coverage.map((check) => {
  const additionalEvidence = coverageEvidence.get(check.dimension);
  return {
    curriculum_version_id: version.id,
    dimension: check.dimension,
    status: additionalEvidence ? "draft" : check.status === "partial" ? "draft" : check.status,
    evidence: { ...(check.evidence ?? {}), ...(additionalEvidence ?? {}) },
    notes: additionalEvidence?.evidenceScope === "availability_confirmed_content_not_ingested"
      ? "The official syllabus confirms these materials are available through the School Support Hub; the actual papers, reports and mark schemes still require separate ingestion and content reconciliation."
      : additionalEvidence?.evidenceScope === "grade_scale_present_threshold_values_not_in_syllabus"
        ? "The syllabus defines grade scales and reporting, but does not provide numerical grade thresholds. Threshold values require separate official series-specific evidence."
        : additionalEvidence?.evidenceScope === "assessment_structure_lists_external_written_and_practical_papers_no_project_component"
          ? "The assessment structure lists external written papers and a practical paper, with no separate coursework or project component identified. Keep this draft until a reviewer confirms the scope interpretation."
          : check.notes ?? null,
    checked_at: now,
  };
});
const { error: coverageError } = await db.from("curriculum_coverage_checks").upsert(coverage, { onConflict: "curriculum_version_id,dimension" });
if (coverageError) throw new Error(`Coverage persistence failed: ${coverageError.message}`);
console.log(JSON.stringify({ sourceId, versionId: version.id, documentId: document.id, hash: fetched.contentHash, bytes: fetched.bytes, pageCount: fetched.pageCount, characters: fetched.text.length, sections: result.extraction.sections.length, knowledge: completeKnowledge.length, sectionKnowledge: knowledge.length, objectiveKnowledge: objectiveKnowledge.length, supplementalKnowledge: supplementalKnowledge.length, verifiedObjectives: count ?? 0, coverage: result.coverage.reduce((a, x) => ({ ...a, [x.status]: (a[x.status] ?? 0) + 1 }), {}), productionVerified: false }, null, 2));
