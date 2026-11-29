import { mkdir, writeFile } from "node:fs/promises";
import { PDFParse } from "pdf-parse";
import { CURRICULUM_SOURCE_WATCHES } from "../src/lib/curriculum/source-watch.ts";
import { discoverSyllabusVersion } from "../src/lib/curriculum/version-discovery.ts";
import { fingerprintExtractedText, fingerprintPdfBytes } from "../src/lib/curriculum/source-fingerprint.ts";
import { resolveWatchedSyllabusVersion, summarizeCurriculumWatchStatus } from "../src/lib/curriculum/source-watch-status.ts";

const outputDir = ".curriculum-watch";
const snapshotDir = `${outputDir}/documents`;
const runAt = new Date().toISOString();

function absoluteUrl(base, href) {
  try { return new URL(href, base).toString(); } catch { return null; }
}

function isAllowed(url, allowedDomains) {
  try {
    const hostname = new URL(url).hostname;
    return allowedDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch { return false; }
}

function discoverDocumentRevision(text) {
  const match = text.match(/(?:This is )?version\\s+(\\d+)\\s*,?\\s*published\\s+([A-Za-z]+\\s+\\d{4})/i)
    ?? text.match(/\\bversion\\s+(\\d+)\\b/i);
  if (!match) return null;
  return {
    version: Number(match[1]),
    publication: match[2] ?? null,
    evidence: match[0].trim(),
  };
}

function extractPdfLinks(html, pageUrl, allowedDomains) {
  const links = new Set();
  const pattern = /href=["']([^"']+)["']/gi;
  for (const match of html.matchAll(pattern)) {
    const candidate = absoluteUrl(pageUrl, match[1]);
    if (!candidate || !isAllowed(candidate, allowedDomains)) continue;
    if (/\.pdf(?:[?#].*)?$/i.test(candidate)) links.add(candidate);
  }
  return [...links];
}

async function fetchPage(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "Shadecode-Curriculum-Watcher/1.0" },
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return { url: response.url, text: await response.text() };
}

async function fetchPdfBytes(url, allowedDomains) {
  const response = await fetch(url, {
    headers: { "user-agent": "Shadecode-Curriculum-Watcher/1.0" },
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  if (!isAllowed(response.url, allowedDomains)) {
    throw new Error(`PDF redirect left the allowed official domains: ${response.url}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  fingerprintPdfBytes(bytes);
  return { url: response.url, bytes };
}

async function extractPdf(bytes) {
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    const result = await parser.getText();
    return result.text ?? "";
  } finally {
    await parser.destroy();
  }
}

await mkdir(snapshotDir, { recursive: true });

const report = {
  runAt,
  watcherVersion: 6,
  sources: [],
};

for (const source of CURRICULUM_SOURCE_WATCHES) {
  const sourceResult = {
    id: source.id,
    boardId: source.boardId,
    qualificationId: source.qualificationId ?? null,
    subjectId: source.subjectId ?? null,
    level: source.level ?? null,
    syllabusId: source.syllabusId ?? null,
    syllabusVersion: source.syllabusVersion ?? null,
    versionDiscovery: null,
    objectiveCodePattern: source.objectiveCodePattern ?? null,
    authority: source.authority,
    kind: source.kind,
    sourceUrl: source.url,
    checkedAt: runAt,
    status: "ok",
    landingPageHash: null,
    documents: [],
    errors: [],
  };

  try {
    let candidates = [];
    if (source.kind === "pdf") {
      candidates = [source.url];
    } else {
      const page = await fetchPage(source.url);
      sourceResult.landingPageHash = fingerprintExtractedText(page.text);
      candidates = source.discoverLinkedDocuments
        ? extractPdfLinks(page.text, page.url, source.allowedDomains)
        : [];
    }

    for (const documentUrl of candidates) {
      try {
        const sourcePdf = await fetchPdfBytes(documentUrl, source.allowedDomains);
        const contentHash = fingerprintPdfBytes(sourcePdf.bytes);
        const text = source.extractText ? await extractPdf(sourcePdf.bytes) : "";
        const extractionHash = fingerprintExtractedText(text);
        const sourceFile = `${snapshotDir}/${contentHash}.pdf`;
        const snapshotFile = `${snapshotDir}/${contentHash}.txt`;
        const discovery = discoverSyllabusVersion(text, sourcePdf.url);
        const documentRevision = discoverDocumentRevision(text);

        await writeFile(sourceFile, sourcePdf.bytes);
        if (text) await writeFile(snapshotFile, text, "utf8");

        const resolvedVersion = resolveWatchedSyllabusVersion({
          configuredVersion: source.syllabusVersion,
          discoveredVersion: discovery.version,
          discoveryConfidence: discovery.confidence,
          discoveryEvidence: discovery.evidence,
        });
        if (!sourceResult.versionDiscovery && discovery.version) {
          sourceResult.versionDiscovery = {
            version: discovery.version,
            confidence: discovery.confidence,
            evidence: discovery.evidence,
          };
        }

        sourceResult.documents.push({
          url: sourcePdf.url,
          requestedUrl: documentUrl,
          title: sourcePdf.url.split("/").pop() ?? sourcePdf.url,
          syllabusVersion: resolvedVersion.version,
          syllabusVersionSource: resolvedVersion.source,
          syllabusVersionConfidence: resolvedVersion.confidence,
          syllabusVersionEvidence: resolvedVersion.evidence,
          documentRevision: documentRevision?.version ?? null,
          documentPublication: documentRevision?.publication ?? null,
          documentRevisionEvidence: documentRevision?.evidence ?? null,
          contentHash,
          sourceBytesPath: sourceFile,
          extractionHash,
          characters: text.length,
          extracted: Boolean(text),
          textPath: text ? snapshotFile : null,
          status: source.extractText ? (text.trim() ? "extracted" : "extraction-empty") : "discovered",
          ...(source.extractText && !text.trim() ? { error: "PDF parser returned no extracted text." } : {}),
        });
      } catch (error) {
        sourceResult.documents.push({
          url: documentUrl,
          status: "extraction-failed",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    sourceResult.status = summarizeCurriculumWatchStatus(sourceResult.documents.map((document) => document.status));
    for (const document of sourceResult.documents) {
      if (document.error) sourceResult.errors.push(`${document.url}: ${document.error}`);
    }
    if (sourceResult.status === "no_documents") {
      sourceResult.errors.push("No official PDF documents were discovered or retrieved for this source.");
    }
  } catch (error) {
    sourceResult.status = "failed";
    sourceResult.errors.push(error instanceof Error ? error.message : String(error));
  }

  report.sources.push(sourceResult);
}

await writeFile(`${outputDir}/latest-report.json`, `${JSON.stringify(report, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
  runAt,
  sourcesChecked: report.sources.length,
  documentsDiscovered: report.sources.reduce((sum, source) => sum + source.documents.length, 0),
  extractedSnapshots: report.sources.reduce((sum, source) => sum + source.documents.filter((document) => document.extracted).length, 0),
  unresolvedVersions: report.sources.reduce((sum, source) => sum + source.documents.filter((document) => !document.syllabusVersion).length, 0),
  failures: report.sources.filter((source) => source.status !== "ok").length,
  report: `${outputDir}/latest-report.json`,
}, null, 2));
