import { createHash } from "node:crypto";

import {
  CURRICULUM_COMPLETENESS_DIMENSIONS,
  type CurriculumCompletenessDimension,
  type CurriculumCoverageCheck,
} from "./completeness";
import type { CurriculumKnowledgeKind } from "./knowledge";

export type CurriculumSourceInput = {
  authority: string;
  sourceUrl: string;
  sourceDocument?: string;
  retrievedAt?: string;
};

export type CurriculumSection = {
  id: string;
  title: string;
  level: number;
  page?: number;
  printedPage?: number;
  text: string;
  parentId?: string;
};

export type CurriculumExtraction = {
  source: CurriculumSourceInput;
  documentHash: string;
  pageCount?: number;
  sections: CurriculumSection[];
  rawText: string;
};

export type CurriculumKnowledgeDraft = {
  kind: CurriculumKnowledgeKind;
  knowledgeKey: string;
  title: string;
  content: string;
  parentKey?: string;
  topicKey?: string;
  objectiveKeys: string[];
  metadata: Record<string, unknown>;
  provenance: Record<string, unknown>;
};

export type CurriculumIngestionResult = {
  extraction: CurriculumExtraction;
  knowledge: CurriculumKnowledgeDraft[];
  coverage: CurriculumCoverageCheck[];
};

const DIMENSION_KINDS: Partial<Record<CurriculumCompletenessDimension, CurriculumKnowledgeKind[]>> = {
  structure: ["topic", "content_scope"],
  scope: ["content_scope"],
  content_scope: ["content_scope"],
  competencies: ["competency"],
  skills: ["skill"],
  prerequisites: ["prerequisite"],
  progression: ["progression"],
  assessment_objectives: ["assessment_requirement"],
  assessment_structure: ["assessment_requirement"],
  paper_components: ["paper_component"],
  assessment_weightings: ["assessment_weighting"],
  examination_format: ["examination_format"],
  practical_requirements: ["practical_activity"],
  project_requirements: ["project_requirement"],
  coursework_requirements: ["assessment_requirement"],
  terminology: ["terminology"],
  constraints: ["constraint"],
  guidance: ["guidance"],
  resources: ["resource"],
};

function hashText(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function normaliseText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Turns already-extracted document text into stable sections. This intentionally
 * does not pretend to understand a PDF layout. Layout-aware extraction belongs
 * at the document boundary; this layer only creates deterministic structure from
 * text that has already been extracted.
 */
export function extractCurriculumText(source: CurriculumSourceInput, rawText: string, pageCount?: number): CurriculumExtraction {
  const normalised = normaliseText(rawText);
  const sections: CurriculumSection[] = [];
  const pageMarkers = [...normalised.matchAll(/^-- (\d+) of (\d+) --$/gm)];

  // PDF extraction preserves explicit page boundaries. Prefer those boundaries
  // over heading heuristics: numbered syllabus lines and page headers otherwise
  // get mistaken for headings, producing empty or fragmented knowledge records.
  if (pageMarkers.length > 0) {
    for (let i = 0; i < pageMarkers.length; i += 1) {
      const marker = pageMarkers[i];
      const page = Number(marker[1]);
      const bodyStart = (marker.index ?? 0) + marker[0].length;
      const bodyEnd = pageMarkers[i + 1]?.index ?? normalised.length;
      const text = normalised.slice(bodyStart, bodyEnd).trim();
      if (!text) continue;
      const printedPageMatch = text.match(/^\s*(\d{1,2})\s+www\.cambridgeinternational\.org/m);
      sections.push({
        id: `page-${page}`,
        title: `Page ${page}`,
        level: 1,
        page,
        ...(printedPageMatch ? { printedPage: Number(printedPageMatch[1]) } : {}),
        text,
      });
    }
  } else {
    const lines = normalised.split("\n");
    let current: CurriculumSection | undefined;
    let index = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const looksLikeHeading = /^(?:\d+(?:\.\d+)*|[A-Z][A-Z\s/&-]{4,})[.)\s-]/.test(trimmed) || /^\d+(?:\.\d+)*\s+/.test(trimmed);
      if (looksLikeHeading) {
        if (current) sections.push(current);
        current = {
          id: `section-${++index}`,
          title: trimmed,
          level: (trimmed.match(/^(\d+(?:\.\d+)*)/)?.[1].split(".").length ?? 1),
          text: "",
        };
      } else if (current) {
        current.text = `${current.text}${current.text ? "\n" : ""}${trimmed}`;
      }
    }
    if (current) sections.push(current);
  }

  return {
    source: { ...source, retrievedAt: source.retrievedAt ?? new Date().toISOString() },
    documentHash: hashText(normalised),
    pageCount,
    sections,
    rawText: normalised,
  };
}

function inferKind(section: CurriculumSection): CurriculumKnowledgeKind {
  const title = `${section.title} ${section.text}`.toLowerCase();
  // Page-level fallback chunks often mention question papers in generic
  // support, grading, or administrative prose. Only treat a page as a paper
  // component when the component terminology appears near its heading.
  const headingContext = [section.title, ...section.text.split("\n").filter(Boolean).slice(0, 8)]
    .join(" ")
    .toLowerCase();
  if (/changes to this syllabus|version history|school feedback|digital accessibility|copyright|quality management|why choose cambridge/.test(headingContext)) return "note";
  if (/^\s*(?:Content overview|AS Level content|A Level content)\s*$/im.test(section.text)) return "topic";
  if (/command words?|glossary/.test(headingContext)) return "terminology";
  if (/assessment overview|assessment routes|there are three routes|assessment objective|assessment criteria|learning objective|grading and reporting|grade scales|how students, teachers and higher education can use the grades|details of the assessment/.test(headingContext)) return "assessment_requirement";
  if (/access arrangements|modified papers|reasonable adjustments/.test(headingContext)) return "constraint";
  if (/making entries|exam administration|supporting teachers/.test(headingContext)) return "guidance";
  if (/before you start|previous study|guided learning hours/.test(headingContext)) return "prerequisite";
  if (/key benefits|key concepts|course aims|\baims\b/.test(headingContext)) return "competency";
  if (/practical|laboratory|experiment|programming exercise/.test(title)) return "practical_activity";
  if (/project/.test(title)) return "project_requirement";
  if (/\bpaper\s*[1-4]\b|\bassessment components?\b|\bexamination paper\b/.test(headingContext)) return "paper_component";
  if (/weight|percentage|marks allocation/.test(title)) return "assessment_weighting";
  if (/exam(ination)? format|duration|time allowed|calculator/.test(title)) return "examination_format";
  if (/prerequisite|prior knowledge/.test(title)) return "prerequisite";
  if (/progression|sequence|builds on/.test(title)) return "progression";
  if (/competenc/.test(title)) return "competency";
  if (/skill/.test(title)) return "skill";
  if (/terminology|glossary|command words?/.test(title)) return "terminology";
  if (/constraint|restriction|must not|not permitted/.test(title)) return "constraint";
  if (/guidance|teaching|teachers?|notes? for/.test(title)) return "guidance";
  if (/resource|recommended|support material/.test(title)) return "resource";
  if (/topic|contents|subject content|syllabus content/.test(title)) return "content_scope";
  return "topic";
}

/**
 * Split page text into numbered syllabus sections while retaining exact printed
 * page provenance. Cambridge subject-content headings use forms such as
 * "1.2 Multimedia" and "13.1 ...". Continuation pages deliberately produce a
 * separate page-scoped chunk for the same section number.
 */
function splitPageIntoSections(page: CurriculumSection, continuation?: CurriculumSection): CurriculumSection[] {
  if (page.page === undefined) return [page];
  // The AS/A Level content overview pages are indexes of section titles,
  // not examinable content. Keep each page intact so numbered references
  // cannot masquerade as full syllabus sections.
  if (
    /(?:AS Level|A Level) content/i.test(page.text)
    && /Syllabus overview/i.test(page.text)
  ) return [page];
  const lines = page.text.split("\n");
  const headingPattern = /^\s*(\d{1,2}\.\d{1,2})(?:\s+)(.+?)\s*$/;
  const headings: Array<{ index: number; id: string; title: string }> = [];

  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(headingPattern);
    if (!match) continue;
    const title = match[2].trim();
    // Ignore references embedded in prose or table rows; syllabus section
    // headings are short standalone labels, not full sentences.
    if (!title || title.length > 110 || /[.!?]$/.test(title)) continue;
    headings.push({ index, id: match[1], title });
  }

  // The PDF's contents/front-matter pages can repeat a numbered section
  // title immediately before unrelated editorial text. Do not treat those
  // references as syllabus content (for example, the 20.2 title on the
  // introductory page followed by a "School feedback" quotation).
  const contentHeadings = headings.filter((heading, index) => {
    const nextHeading = headings[index + 1];
    const body = lines.slice(heading.index + 1, nextHeading?.index ?? lines.length).join("\n");
    return !/^\s*School feedback:/im.test(body) && !/^\s*Feedback from:/im.test(body);
  });

  if (!contentHeadings.length) {
    // Some Cambridge subject-content tables continue on the next PDF page
    // without repeating their numbered heading. Preserve that section link,
    // but never carry it into assessment/guidance pages.
    if (
      continuation?.id.match(/^section-\d{1,2}\.\d{1,2}-page-/)
      && continuation.page !== undefined
      && page.page === continuation.page + 1
      && /Subject content/i.test(page.text)
    ) {
      const sectionNumber = continuation.id.match(/^section-(\d{1,2}\.\d{1,2})-page-/)?.[1];
      if (sectionNumber) {
        return [{
          id: `section-${sectionNumber}-page-${page.page}`,
          title: `${continuation.title.replace(/\s+continued$/i, "")} continued`,
          level: 2,
          page: page.page,
          ...(page.printedPage !== undefined ? { printedPage: page.printedPage } : {}),
          text: page.text,
          parentId: page.id,
        }];
      }
    }
    return [page];
  }

  const output: CurriculumSection[] = [];
  const preface = lines.slice(0, contentHeadings[0].index).join("\n").trim();
  if (preface && !/^Cambridge International .*syllabus for \d{4}/i.test(preface)) {
    output.push({
      id: `page-${page.page}-context`,
      title: `Page ${page.page} context`,
      level: 2,
      page: page.page,
      ...(page.printedPage !== undefined ? { printedPage: page.printedPage } : {}),
      text: preface,
      parentId: page.id,
    });
  }

  for (let index = 0; index < contentHeadings.length; index += 1) {
    const heading = contentHeadings[index];
    const next = contentHeadings[index + 1];
    const body = lines.slice(heading.index + 1, next?.index ?? lines.length).join("\n").trim();
    const text = [heading.title, body].filter(Boolean).join("\n");
    if (!text.trim()) continue;
    output.push({
      id: `section-${heading.id}-page-${page.page}`,
      title: `${heading.id} ${heading.title}`,
      level: 2,
      page: page.page,
      ...(page.printedPage !== undefined ? { printedPage: page.printedPage } : {}),
      text,
      parentId: page.id,
    });
  }
  return output;
}

export function buildKnowledgeDrafts(extraction: CurriculumExtraction): CurriculumKnowledgeDraft[] {
  const structuredSections: CurriculumSection[] = [];
  let previousNumberedSection: CurriculumSection | undefined;
  for (const page of extraction.sections) {
    const chunks = splitPageIntoSections(page, previousNumberedSection);
    structuredSections.push(...chunks);
    const numberedChunks = chunks.filter((chunk) => /^section-\d{1,2}\.\d{1,2}-page-/.test(chunk.id));
    if (numberedChunks.length) {
      previousNumberedSection = numberedChunks[numberedChunks.length - 1];
    } else if (page.page === undefined || !/Subject content/i.test(page.text)) {
      previousNumberedSection = undefined;
    }
  }
  return structuredSections.map((section) => {
    const sectionNumber = section.id.match(/^section-(\d{1,2}\.\d{1,2})-page-/)?.[1];
    const isSection = Boolean(sectionNumber);
    // A numbered subject-content section is content scope even when its table
    // contains the repeated column label "Notes and guidance".
    const kind = isSection ? "content_scope" : inferKind(section);
    return {
      kind,
      knowledgeKey: isSection
        ? `${kind}:section-${sectionNumber}-page-${section.page}`
        : `${kind}:${section.id}`,
      title: section.title,
      content: section.text,
      parentKey: section.parentId,
      ...(sectionNumber ? { topicKey: sectionNumber } : {}),
      objectiveKeys: [],
      metadata: {
        level: section.level,
        documentHash: extraction.documentHash,
        ...(section.page !== undefined ? { pdfPage: section.page } : {}),
        ...(section.printedPage !== undefined ? { sourcePage: section.printedPage } : {}),
        ...(sectionNumber ? { syllabusSection: sectionNumber } : {}),
        extractionGranularity: isSection ? "numbered_syllabus_section" : "page_fallback",
      },
      provenance: {
        authority: extraction.source.authority,
        sourceDocument: extraction.source.sourceDocument ?? extraction.source.sourceUrl,
        sourceUrl: extraction.source.sourceUrl,
        retrievedAt: extraction.source.retrievedAt,
        sectionOrPage: section.page ? `page ${section.page}` : section.title,
        ...(section.page !== undefined ? { pdfPage: section.page } : {}),
        ...(section.printedPage !== undefined ? { sourcePage: section.printedPage } : {}),
        ...(sectionNumber ? { sourceSection: sectionNumber } : {}),
        mappingStatus: "pending",
        versionSource: "document",
      },
    };
  });
}

function hasKind(knowledge: CurriculumKnowledgeDraft[], kinds: CurriculumKnowledgeKind[]): boolean {
  return knowledge.some((item) => kinds.includes(item.kind) && item.content.trim().length > 0);
}

/**
 * Produces conservative evidence. Identity, source, document, provenance and
 * objectives must be established by the caller from authoritative metadata.
 * This function never upgrades a dimension merely because a document exists.
 */
export function buildCoverageChecks(
  extraction: CurriculumExtraction,
  knowledge: CurriculumKnowledgeDraft[],
  verifiedObjectiveCount: number,
): CurriculumCoverageCheck[] {
  return CURRICULUM_COMPLETENESS_DIMENSIONS.map((dimension) => {
    if (dimension === "identity" || dimension === "source" || dimension === "provenance") {
      return { dimension, status: "partial", notes: "Must be verified against registry and authoritative source metadata." };
    }
    if (dimension === "document") {
      return {
        dimension,
        status: extraction.rawText.length > 0 ? "partial" : "missing",
        evidence: { documentHash: extraction.documentHash, pageCount: extraction.pageCount },
        notes: "Extraction exists; human/automated reconciliation must still establish full-document coverage.",
      };
    }
    if (dimension === "objectives") {
      return {
        dimension,
        status: verifiedObjectiveCount > 0 ? "partial" : "missing",
        evidence: { verifiedObjectiveCount },
        notes: "Objective verification is necessary but never sufficient for production completeness.",
      };
    }
    if (dimension === "change_history" || dimension === "past_paper_coverage" || dimension === "mark_scheme_coverage" || dimension === "examiner_report_coverage" || dimension === "grade_threshold_coverage") {
      return { dimension, status: "missing", notes: "Requires separate authoritative evidence reconciliation." };
    }
    const kinds = DIMENSION_KINDS[dimension];
    if (!kinds) return { dimension, status: "missing", notes: "No automated evidence mapping is defined yet." };
    return {
      dimension,
      status: hasKind(knowledge, kinds) ? "partial" : "missing",
      evidence: hasKind(knowledge, kinds) ? { knowledgeKinds: kinds } : undefined,
      notes: "Presence is detected automatically; production verification requires complete scope reconciliation.",
    };
  });
}

export function ingestExtractedCurriculum(
  source: CurriculumSourceInput,
  rawText: string,
  options: { pageCount?: number; verifiedObjectiveCount?: number } = {},
): CurriculumIngestionResult {
  const extraction = extractCurriculumText(source, rawText, options.pageCount);
  const knowledge = buildKnowledgeDrafts(extraction);
  const coverage = buildCoverageChecks(extraction, knowledge, options.verifiedObjectiveCount ?? 0);
  return { extraction, knowledge, coverage };
}
