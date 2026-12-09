/**
 * src/lib/topicMastery/paperScope.ts
 *
 * Reads the syllabus code Cambridge prints on every question paper
 * ("... PHYSICS 9702/22 ...") so a paper-learning session knows exactly which
 * syllabus, and which paper, its questions came from. That removes the
 * guesswork for subsection titles that repeat across papers or levels.
 *
 * Paper number is the first digit of the two-digit component code: 9709/32 is
 * Paper 3 (variant 2).
 */

export interface PaperScope {
  syllabusId: string;
  /** Paper number within the syllabus, when it could be read. */
  paper?: number;
}

const SUPPORTED_CODES: Record<string, number> = {
  "0478": 2,
  "0580": 4,
  "0610": 6,
  "0620": 6,
  "0625": 6,
  "9700": 5,
  "9701": 5,
  "9702": 5,
  "9709": 6,
  "9618": 4,
};

const CODE_PATTERN = /\b(0478|0580|0610|0620|0625|9700|9701|9702|9709|9618)\s*\/\s*(\d)(\d)\b/g;

const ZIMSEC_SUBJECTS: Array<{ pattern: RegExp; slug: string }> = [
  { pattern: /\bCOMPUTER\s+SCIENCE\b/i, slug: "computer-science" },
  { pattern: /\bCOMBINED\s+SCIENCE\b/i, slug: "combined-science" },
  { pattern: /\bBUSINESS\s+STUDIES\b/i, slug: "business-studies" },
  { pattern: /\bENGLISH\s+LANGUAGE\b/i, slug: "english-language" },
  { pattern: /\bMATHEMATICS\b/i, slug: "mathematics" },
  { pattern: /\bGEOGRAPHY\b/i, slug: "geography" },
  { pattern: /\bAGRICULTURE\b/i, slug: "agriculture" },
  { pattern: /\bACCOUNTING\b/i, slug: "accounting" },
  { pattern: /\bCHEMISTRY\b/i, slug: "chemistry" },
  { pattern: /\bBIOLOGY\b/i, slug: "biology" },
  { pattern: /\bPHYSICS\b/i, slug: "physics" },
  { pattern: /\bECONOMICS\b/i, slug: "economics" },
  { pattern: /\bCOMMERCE\b/i, slug: "commerce" },
  { pattern: /\bHISTORY\b/i, slug: "history" },
  { pattern: /\bSHONA\b/i, slug: "shona" },
  { pattern: /\bNDEBELE\b/i, slug: "ndebele" },
];

const ZIMSEC_SYLLABUS_IDS = [
  "zimsec-accounting-a", "zimsec-accounting-o", "zimsec-agriculture-o",
  "zimsec-biology-a", "zimsec-biology-o", "zimsec-business-studies-o",
  "zimsec-chemistry-a", "zimsec-chemistry-o", "zimsec-combined-science-o",
  "zimsec-commerce-o", "zimsec-computer-science-a", "zimsec-computer-science-o",
  "zimsec-economics-a", "zimsec-english-language-o", "zimsec-geography-a",
  "zimsec-geography-o", "zimsec-history-o", "zimsec-mathematics-a",
  "zimsec-mathematics-o", "zimsec-ndebele-o", "zimsec-physics-a",
  "zimsec-physics-o", "zimsec-shona-o",
] as const;

function detectZimsecScope(pageTexts: string[]): PaperScope | null {
  const text = pageTexts.filter(Boolean).join("\n");
  if (!/\bZIMSEC\b/i.test(text)) return null;
  const level = /\b(?:A\s*LEVEL|ADVANCED\s+LEVEL)\b/i.test(text)
    ? "a"
    : /\b(?:O\s*LEVEL|ORDINARY\s+LEVEL)\b/i.test(text) ? "o" : null;
  if (!level) return null;
  const subject = ZIMSEC_SUBJECTS.find(item => item.pattern.test(text));
  if (!subject) return null;
  const syllabusId = `zimsec-${subject.slug}-${level}`;
  return ZIMSEC_SYLLABUS_IDS.includes(syllabusId as typeof ZIMSEC_SYLLABUS_IDS[number]) ? { syllabusId } : null;
}

/** Scans extracted page text (first match wins; the cover page prints it first). */
export function detectPaperScope(pageTexts: string[]): PaperScope | null {
  for (const text of pageTexts) {
    if (!text) continue;
    CODE_PATTERN.lastIndex = 0;
    const match = CODE_PATTERN.exec(text);
    if (!match) continue;

    const code = match[1];
    const paper = Number(match[2]);
    const scope: PaperScope = { syllabusId: `cambridge-${code}` };
    if (paper >= 1 && paper <= SUPPORTED_CODES[code]) scope.paper = paper;
    return scope;
  }
  return detectZimsecScope(pageTexts);
}

/** Defensive read of the value we stored in paper_learning_sessions.source_metadata. */
export function readPaperScope(metadata: unknown): PaperScope | null {
  if (!metadata || typeof metadata !== "object") return null;
  const raw = (metadata as Record<string, unknown>).paperScope;
  if (!raw || typeof raw !== "object") return null;
  const { syllabusId, paper } = raw as Record<string, unknown>;
  if (typeof syllabusId !== "string" || (!/^cambridge-(0478|0580|0610|0620|0625|9700|9701|9702|9709|9618)$/.test(syllabusId) && !ZIMSEC_SYLLABUS_IDS.includes(syllabusId as typeof ZIMSEC_SYLLABUS_IDS[number]))) return null;
  return typeof paper === "number" && Number.isInteger(paper) ? { syllabusId, paper } : { syllabusId };
}
