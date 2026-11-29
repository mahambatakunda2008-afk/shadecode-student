export interface CurriculumDocumentRevision {
  version: number;
  publication: string | null;
  evidence: string;
}

/**
 * Reads the document-edition stamp printed in Cambridge syllabus PDFs.
 * This is deliberately separate from the examination-cycle syllabusVersion.
 */
export function discoverCurriculumDocumentRevision(text: string): CurriculumDocumentRevision | null {
  const frontMatter = text.slice(0, 12_000);
  const match = frontMatter.match(/(?:This is )?version\s+(\d+)\s*,?\s*published\s+([A-Za-z]+\s+\d{4})/i)
    ?? frontMatter.match(/\bversion\s+(\d+)\b/i);
  if (!match) return null;
  return {
    version: Number(match[1]),
    publication: match[2] ?? null,
    evidence: match[0].replace(/\s+/g, " ").trim(),
  };
}
