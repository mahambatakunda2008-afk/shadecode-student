export interface ExtractedQuestion {
  questionNumber: string;
  questionText: string;
  marks: number | null;
  sourcePageStart: number | null;
  sourcePageEnd: number | null;
  extractionMethod: 'explicit-numbering' | 'plain-numbering' | 'cambridge-numbering';
  extractionConfidence: number;
  textQualityScore: number;
  qualityFlags: string[];
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

const EXPLICIT_TOP_LEVEL = /^\s*(\d{1,2})[.)]\s+(.+)$/;
const PLAIN_TOP_LEVEL = /^\s*(\d{1,2})\s+((?!\([a-z]\)|[a-z]\))\S.*)$/i;
const MARKS_PATTERN = /\[\s*(\d{1,3})\s*\]/g;
const TOTAL_MARKS_PATTERN = /\[\s*total\s*:\s*(\d{1,3})\s*\]/i;
const CAMBRIDGE_TOP_LEVEL = /^\s*(\d{1,2})\s+\(\s*a\s*\)\s*(.*)$/i;
function normalizeLine(line: string): string {
  return line.replace(/[ \t]+/g, ' ').trim();
}

function cleanBlock(lines: string[]): string {
  return lines
    .map(normalizeLine)
    .filter(Boolean)
    .join(' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

/**
 * Assess transcription quality separately from question-boundary confidence.
 * A correctly detected question number does not mean its wording or notation
 * was reconstructed faithfully from the PDF text layer.
 */
export function assessExtractedTextQuality(text: string) {
  const flags: string[] = [];
  if (/\uFFFD/.test(text)) flags.push("replacement_characters");
  const hasPrivateUseGlyph = Array.from(text).some(character => {
    const codePoint = character.codePointAt(0) ?? 0;
    return (codePoint >= 0xe000 && codePoint <= 0xf8ff) ||
      (codePoint >= 0xf0000 && codePoint <= 0xffffd) ||
      (codePoint >= 0x100000 && codePoint <= 0x10fffd);
  });
  if (hasPrivateUseGlyph) flags.push("private_use_glyphs");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) flags.push("control_characters");
  // PDF text layers often flatten superscripts/subscripts into ordinary digits.
  // Keep the readable transcription, but request visual reconciliation by Cortex.
  if (/\b(?:cm|mm|km|m|s|kg|N|Pa|J|W|V|A)\s*[-+]?\d{1,2}\b|\b\d+(?:\.\d+)?\s*[×x]\s*10\s*\^?\s*[-+]?\d+/i.test(text)) {
    flags.push("possible_math_formatting_loss");
  }
  let repeatedGlyphs = false;
  let previousGlyph = "";
  let glyphRunLength = 0;
  for (const glyph of text) {
    // PDF text layers commonly contain alignment padding. Repeated spaces or
    // tabs are layout, not damaged glyphs, and must not trigger visual review.
    if (/\s/.test(glyph)) {
      previousGlyph = "";
      glyphRunLength = 0;
      continue;
    }
    glyphRunLength = glyph === previousGlyph ? glyphRunLength + 1 : 1;
    previousGlyph = glyph;
    if (glyphRunLength >= 8) {
      repeatedGlyphs = true;
      break;
    }
  }
  if (repeatedGlyphs) flags.push("repeated_glyphs");
  const score = Math.max(0, 1 - flags.reduce((total, flag) => total + (flag === "possible_math_formatting_loss" ? 0.08 : 0.3), 0));
  return { textQualityScore: Number(score.toFixed(2)), qualityFlags: flags };
}

function parseQuestion(
  currentNumber: string,
  currentLines: string[],
  sourcePageStart: number,
  sourcePageEnd: number,
  extractionMethod: ExtractedQuestion['extractionMethod'],
): ExtractedQuestion | null {
  const raw = cleanBlock(currentLines);
  if (!raw) return null;

  // A question may span pages and contain more than one [Total: N]
  // marker in imperfect PDF text order. Use the final marker in the
  // reconstructed question block, not the first page's subtotal.
  const totalMarkMatches = [...raw.matchAll(new RegExp(TOTAL_MARKS_PATTERN.source, 'gi'))];
  const markMatches = [...raw.matchAll(MARKS_PATTERN)];
  const marks = totalMarkMatches.length
    ? Number(totalMarkMatches[totalMarkMatches.length - 1][1])
    : markMatches.length
      ? Number(markMatches[markMatches.length - 1][1])
      : null;
  const questionText = raw
    .replace(/\[\s*(?:total\s*:\s*)?\d{1,3}\s*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (questionText.length < 3) return null;

  // This is extraction confidence, not correctness or topic confidence.
  // Explicit punctuation is stronger evidence of a top-level boundary than
  // the more ambiguous plain-number format.
  const confidence = extractionMethod === 'explicit-numbering' ? 0.98 : extractionMethod === 'cambridge-numbering' ? 0.96 : 0.9;

  const textQuality = assessExtractedTextQuality(questionText);
  return {
    questionNumber: currentNumber,
    questionText,
    ...textQuality,
    marks,
    sourcePageStart,
    sourcePageEnd,
    extractionMethod,
    extractionConfidence: confidence,
  };
}

/**
 * Conservative parser for question-paper text with page provenance.
 * It recognizes explicit numbered questions, Cambridge "1 (a)" question
 * starts, and plain numbered questions while rejecting other subparts.
 */
export function extractTopLevelQuestionsFromPages(pages: ExtractedPage[]): ExtractedQuestion[] {
  const questions: ExtractedQuestion[] = [];
  let currentNumber: string | null = null;
  let currentLines: string[] = [];
  let sourcePageStart = 0;
  let sourcePageEnd = 0;
  let extractionMethod: ExtractedQuestion['extractionMethod'] = 'plain-numbering';
  let cambridgePaperMode = false;

  const flush = () => {
    if (!currentNumber) return;
    const question = parseQuestion(
      currentNumber,
      currentLines,
      sourcePageStart,
      sourcePageEnd,
      extractionMethod,
    );
    if (question) questions.push(question);
  };

  let lastAcceptedNumber: number | null = null;
  for (const page of pages) {
    const normalized = page.text.replace(/\r\n?/g, '\n').replace(/\f/g, '\n');
    // Blank pages can still contain barcode/footer glyphs in PDF text streams.
    // Ignore the entire page so those artifacts cannot extend the prior question.
    if (/^\s*(?:BLANK PAGE|THIS PAGE IS INTENTIONALLY LEFT BLANK)\s*$/im.test(normalized)) continue;
    const lines = normalized.split('\n');
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      let line = lines[lineIndex]
        .replace(/DO NOT WRITE IN THIS MARGIN/gi, " ")
        .replace(/\.{5,}/g, " ")
        .trim();
      // Ignore recurring Cambridge page furniture without discarding a
      // standalone question number immediately followed by its (a) part.
      if (!line ||
          // Cambridge barcodes and their control-character payloads are
          // emitted as selectable text by some PDFs. They are not question
          // content and must not extend the previous question's page span.
          /^\*\s*[\d\s]{10,}\s*\*$/.test(line) ||
          /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(line) ||
          /^\d{4}\/\d{2}\/[^\s]+\/[^\s]+\/\d{2}$/.test(line) ||
          /^©\s*UCLES\b/i.test(line) || /^\[\s*Turn over\s*\]$/i.test(line) ||
          /^(?:BLANK PAGE|THIS PAGE IS INTENTIONALLY LEFT BLANK)$/i.test(line)) {
        continue;
      }
      // PDF text extraction can place the question number and its first
      // Cambridge subpart on separate visual rows (especially near page
      // headers). Rejoin only the unambiguous "N" + "(a)" pair.
      const numberOnly = /^\s*(\d{1,2})\s*$/.exec(line);
      const nextCambridgePart = lines[lineIndex + 1]?.match(/^\s*\(\s*a\s*\)\s*(.*)$/i);
      if (numberOnly && nextCambridgePart) {
        line = `${numberOnly[1]} (a) ${nextCambridgePart[1]}`;
        lineIndex += 1;
      }
      // A standalone numeral at the top of a Cambridge page is usually
      // the printed page number. Only discard it after giving the split
      // question-number + (a) form above a chance to rejoin.
      if (/^\d{1,3}$/.test(line)) continue;
      const explicit = EXPLICIT_TOP_LEVEL.exec(line);
      const cambridge = explicit ? null : CAMBRIDGE_TOP_LEVEL.exec(line);
      const plain = explicit || cambridge ? null : PLAIN_TOP_LEVEL.exec(line);
      const match = explicit ?? cambridge ?? plain;
      const candidateNumber = match ? Number(match[1]) : Number.NaN;
      // Plain numbering is ambiguous on cover/data pages ("1 hour 15 minutes",
      // formula labels, etc.). Require question-like wording before accepting it.
      const plainLooksLikeQuestion = /^(?:a|an|the|state|define|describe|explain|calculate|solve|answer|question|main|next|determine|show|find|sketch|draw|deduce|suggest|compare|estimate|write|give|name|identify|use|construct|complete|derive|prove|evaluate|discuss|outline|measure|plot|label|what|which|why|how)\b/i.test(match?.[2] ?? "");
      // Reject repeated page furniture, list numbering and implausible jumps.
      // Cambridge papers start each top-level question with "N (a)".
      // Detect that boundary directly and require strictly increasing question
      // numbers. Do not depend on a mode flag that can be affected by noisy
      // cover/data-page numbering before Question 1.
      // "N (a)" is the strongest Cambridge question-start signal. Permit
      // skipped question numbers, but never let numbered lettered subparts
      // become top-level boundaries.
      const acceptedCambridgeBoundary = Boolean(
        cambridge &&
        Number.isInteger(candidateNumber) &&
        candidateNumber >= 1 &&
        candidateNumber <= 40 &&
        (lastAcceptedNumber === null || candidateNumber > lastAcceptedNumber),
      );
      const acceptedExplicitBoundary = Boolean(
        explicit &&
        Number.isInteger(candidateNumber) &&
        candidateNumber >= 1 &&
        candidateNumber <= 40 &&
        (lastAcceptedNumber === null || candidateNumber === lastAcceptedNumber + 1),
      );
      const acceptedPlainBoundary = Boolean(
        !cambridge &&
        !explicit &&
        match &&
        plainLooksLikeQuestion &&
        Number.isInteger(candidateNumber) &&
        candidateNumber >= 1 &&
        candidateNumber <= 40 &&
        (lastAcceptedNumber === null || candidateNumber === lastAcceptedNumber + 1),
      );
      const accepted = acceptedCambridgeBoundary || acceptedExplicitBoundary || acceptedPlainBoundary;
      if (accepted && match) {
        flush();
        currentNumber = match[1];
        currentLines = [cambridge ? `(a) ${match[2]}` : match[2]];
        sourcePageStart = page.pageNumber;
        sourcePageEnd = page.pageNumber;
        extractionMethod = explicit ? 'explicit-numbering' : cambridge ? 'cambridge-numbering' : 'plain-numbering';
        if (cambridge) cambridgePaperMode = true;
        lastAcceptedNumber = candidateNumber;
      } else if (match) {
        // Repeated or implausible explicit numbering is page furniture, not
        // question content. Other numbered subparts remain attached to the
        // current question so their wording is preserved.
        const repeatedOrInvalidExplicit = Boolean(explicit && currentNumber && candidateNumber <= (lastAcceptedNumber ?? 0));
        if (currentNumber && !repeatedOrInvalidExplicit && !explicit && (cambridge || plain)) {
          currentLines.push(line);
          sourcePageEnd = page.pageNumber;
        }
      } else if (currentNumber) {
        currentLines.push(line);
        sourcePageEnd = page.pageNumber;
      }
    }
  }
  flush();

  return questions.filter((question, index, all) => {
    const previous = all[index - 1];
    return !previous || previous.questionNumber !== question.questionNumber;
  });
}

/**
 * Backwards-compatible text-only extractor for callers that do not have page
 * information. New ingestion should prefer extractTopLevelQuestionsFromPages.
 */
export function extractTopLevelQuestions(text: string): ExtractedQuestion[] {
  return extractTopLevelQuestionsFromPages([{ pageNumber: 1, text }]);
}

export function normalizeExtractedQuestionText(text: string): string {
  return cleanBlock(text.split('\n'));
}

export function hasContiguousCambridgeQuestionSequence(
  questions: Array<Pick<ExtractedQuestion, "questionNumber" | "extractionMethod">>,
): boolean {
  if (!questions.length || !questions.every(question => question.extractionMethod === "cambridge-numbering")) return true;
  const numbers = questions.map(question => Number(question.questionNumber));
  if (numbers.some(number => !Number.isInteger(number) || number < 1)) return false;
  return numbers.every((number, index) => index === 0 || number === numbers[index - 1] + 1);
}

export function matchesDeclaredPaperMarkTotal(
  questions: Array<Pick<ExtractedQuestion, "marks">>,
  declaredTotal: number | null,
): boolean {
  if (declaredTotal === null) return true;
  if (!questions.length || questions.some(question => question.marks === null)) return false;
  return questions.reduce((sum, question) => sum + (question.marks ?? 0), 0) === declaredTotal;
}
