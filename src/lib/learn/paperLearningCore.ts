/**
 * Runtime-neutral paper-learning contracts and algorithms.
 * Safe to import from Cloudflare Workers, browsers and native adapters.
 */
import { assessExtractedTextQuality } from "@/lib/exam/question-extraction";

export type PaperPage = {
  pageNumber: number;
  text: string;
  textHash: string;
  visual: {
    width: number;
    height: number;
    imageCount: number;
    vectorGraphicCount: number;
    hasVisualContent: boolean;
  };
};


export type PaperQuestion = {
  questionNumber: string;
  sourcePageStart: number;
  sourcePageEnd: number;
  questionText: string;
  extractionMethod: string;
  extractionConfidence: number;
  marks: number | null;
};

export type PaperQuestionCorrection = {
  questionNumber: string;
  correctedText: string;
};

export function hasVisualReferenceInText(text: string) {
  return /\b(?:fig(?:ure)?\.?\s*\d|diagram|graph|circuit|schematic|apparatus|table\s+\d|chart|sketch|plot|illustrat(?:ed|ion)|shown\s+(?:below|above)|vector\s+diagram|nuclear\s+chart)\b/i.test(text);
}

/** Return original PDF page numbers that must be inspected as images. */
export function pagesRequiringVisualInspection(pages: PaperPage[]) {
  return pages
    // A page with no selectable text may be a scan. It must be rendered for
    // visual/OCR inspection rather than silently omitted from the AI evidence.
    .filter(page => !page.text.trim() || page.visual?.hasVisualContent || hasVisualReferenceInText(page.text) || assessExtractedTextQuality(page.text).qualityFlags.length > 0)
    .map(page => page.pageNumber);
}


export function validateQuestionTraceability(
  questions: Array<Pick<PaperQuestion, "questionNumber" | "sourcePageStart" | "sourcePageEnd">>,
  blocks: Array<{ questionNumbers?: string[]; sourcePages?: number[] }>,
) {
  if (!questions.length) return true;
  const referenced = new Set<string>();
  for (const block of blocks) {
    const numbers = Array.isArray(block.questionNumbers) ? block.questionNumbers : [];
    const sourcePages = Array.isArray(block.sourcePages) ? block.sourcePages : [];
    for (const number of numbers) {
      const question = questions.find(item => item.questionNumber === number);
      if (!question) return false;
      if (!sourcePages.some(page => page >= question.sourcePageStart && page <= question.sourcePageEnd)) return false;
      referenced.add(number);
    }
  }
  return questions.every(question => referenced.has(question.questionNumber));
}


export function buildPaperSourceText(pages: PaperPage[]) {
  return pages
    .map((page) => {
      const visualInfo = page.visual;
      const visual = visualInfo?.hasVisualContent
        ? `[VISUAL CONTENT DETECTED: ${visualInfo.imageCount} embedded image operation(s), ${visualInfo.vectorGraphicCount} vector graphic operation(s), page ${visualInfo.width}×${visualInfo.height}pt. The extracted text does not fully represent this visual content. Do not invent what it contains.]`
        : visualInfo
          ? `[No embedded image/vector operations detected; page dimensions ${visualInfo.width}×${visualInfo.height}pt.]`
          : `[Visual inspection metadata unavailable. Do not infer diagrams, images, or layout that are not represented in extracted text.]`;
      return `=== SOURCE PAGE ${page.pageNumber} ===\n${visual}\n${page.text || "[No selectable text extracted. The page may contain an image, scan, or diagram.]"}`;
    })
    .join("\n\n");
}


export function normalizePageRange(start: number, end: number, pageCount: number) {
  const safeStart = Math.max(1, Math.min(pageCount, Math.trunc(start)));
  const safeEnd = Math.max(safeStart, Math.min(pageCount, Math.trunc(end)));
  return { start: safeStart, end: safeEnd };
}

/**
 * Empty page inputs mean the complete PDF. HTML number inputs submit empty
 * strings, so callers must not coerce those strings with Number("") (zero).
 */
export function resolvePaperPageRange(start: string | null, end: string | null, pageCount: number) {
  const parsedStart = start?.trim() ? Number(start) : 1;
  const parsedEnd = end?.trim() ? Number(end) : pageCount;
  return normalizePageRange(
    Number.isFinite(parsedStart) ? parsedStart : 1,
    Number.isFinite(parsedEnd) ? parsedEnd : pageCount,
    pageCount,
  );
}


export function selectPaperQuestions<T extends { questionNumber: string }>(questions: T[], requestedNumbers: string[]) {
  const requested = [...new Set(requestedNumbers.map(number => number.trim()).filter(Boolean))];
  if (!requested.length) return { selected: questions, requestedNumbers: [], missingNumbers: [] as string[] };
  const available = new Set(questions.map(question => question.questionNumber));
  const selected = questions.filter(question => requested.includes(question.questionNumber));
  const missingNumbers = requested.filter(number => !available.has(number));
  return { selected, requestedNumbers: requested, missingNumbers };
}


export function applyQuestionCorrections<T extends { questionNumber: string; questionText: string }>(
  questions: T[],
  corrections: PaperQuestionCorrection[],
) {
  const correctionMap = new Map(
    corrections
      .map(item => ({ questionNumber: item.questionNumber.trim(), correctedText: item.correctedText.trim() }))
      .filter(item => item.questionNumber && item.correctedText.length >= 3 && item.correctedText.length <= 6000)
      .map(item => [item.questionNumber, item.correctedText]),
  );
  const invalidNumbers = corrections
    .map(item => item.questionNumber.trim())
    .filter(Boolean)
    .filter(number => !questions.some(question => question.questionNumber === number));
  if (invalidNumbers.length) {
    return { questions, appliedNumbers: [] as string[], invalidNumbers: [...new Set(invalidNumbers)] };
  }
  const appliedNumbers: string[] = [];
  const corrected = questions.map(question => {
    const replacement = correctionMap.get(question.questionNumber);
    if (!replacement || replacement === question.questionText.trim()) return question;
    appliedNumbers.push(question.questionNumber);
    return { ...question, questionText: replacement };
  });
  return { questions: corrected, appliedNumbers, invalidNumbers: [] as string[] };
}


export { extractTopLevelQuestionsFromPages } from "../exam/question-extraction";
