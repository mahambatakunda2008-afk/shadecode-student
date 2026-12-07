"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, FileCheck2, RefreshCw, ShieldCheck } from "lucide-react";

type KnowledgeRecord = {
  id: string;
  knowledge_key: string;
  title: string;
  kind: string;
  content: string;
  topic_key: string | null;
  objective_keys: string[] | null;
  status: string;
  provenance: Record<string, any>;
  metadata: Record<string, any>;
};

type ObjectiveRecord = {
  id: string;
  objective_key: string;
  title: string;
  description: string;
  status: string;
  provenance: Record<string, any>;
};

type CoverageRecord = {
  dimension: string;
  status: string;
  evidence: Record<string, any>;
  notes: string | null;
  linkedKnowledge?: Array<{ knowledge_key: string; title: string; kind: string; content: string; provenance: Record<string, any> }>;
};

type ReviewPayload = {
  version: { id: string; syllabus_id: string; syllabus_version: string; status: string; source_document_id?: string | null; document_hash?: string | null };
  knowledge: KnowledgeRecord[];
  count: number;
  objectives: ObjectiveRecord[];
  objectiveCount: number;
  page: number;
  pageSize: number;
  coverage: CoverageRecord[];
};

const KIND_OPTIONS = [
  "assessment_requirement", "content_scope", "paper_component", "practical_activity",
  "skill", "topic", "terminology", "guidance", "constraint", "competency",
  "resource", "prerequisite", "progression", "note",
];

const SOURCE_URL = "https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf";

export default function CurriculumReviewPage() {
  const [payload, setPayload] = useState<ReviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (kind) params.set("kind", kind);
      if (search.trim()) params.set("q", search.trim());
      const response = await fetch(`/api/admin/curriculum?${params.toString()}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Could not load curriculum evidence.");
      setPayload(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load curriculum evidence.");
    } finally {
      setLoading(false);
    }
  }, [kind, page, search]);

  useEffect(() => { void load(); }, [load]);

  const coverageSummary = useMemo(() => {
    const coverage = payload?.coverage ?? [];
    return {
      total: coverage.length,
      draft: coverage.filter((item) => item.status === "draft").length,
      mapped: coverage.filter((item) => (Array.isArray(item.evidence?.sourcePages) && item.evidence.sourcePages.length > 0)
        || (Array.isArray(item.evidence?.sourceSections) && item.evidence.sourceSections.length > 0)
        || (Array.isArray(item.evidence?.knowledgeKeys) && item.evidence.knowledgeKeys.length > 0)).length,
      missing: coverage.filter((item) => item.status === "missing" || !item.evidence || Object.keys(item.evidence).length === 0).length,
      verified: coverage.filter((item) => item.status === "verified" || item.status === "not_applicable").length,
    };
  }, [payload]);

  const approve = async (record: KnowledgeRecord) => {
    setBusyId(record.id);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch("/api/admin/curriculum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          knowledgeId: record.id,
          sourceReviewed: confirmed[record.id] === true,
          reviewNote: notes[record.id] ?? "",
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Approval failed.");
      setNotice(`Verified: ${record.title}`);
      setNotes((current) => ({ ...current, [record.id]: "" }));
      setConfirmed((current) => ({ ...current, [record.id]: false }));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Approval failed.");
    } finally {
      setBusyId(null);
    }
  };

  const approveCoverage = async (dimension: string) => {
    const key = `coverage:${dimension}`;
    setBusyId(key);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch("/api/admin/curriculum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review_coverage",
          dimension,
          sourceReviewed: confirmed[key] === true,
          reviewNote: notes[key] ?? "",
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Coverage approval failed.");
      setNotice(`Verified coverage: ${humanize(dimension)}`);
      setNotes((current) => ({ ...current, [key]: "" }));
      setConfirmed((current) => ({ ...current, [key]: false }));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Coverage approval failed.");
    } finally {
      setBusyId(null);
    }
  };

  const approveObjective = async (objective: ObjectiveRecord) => {
    setBusyId(objective.id);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch("/api/admin/curriculum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review_objective",
          objectiveId: objective.id,
          sourceReviewed: confirmed[`objective:${objective.id}`] === true,
          reviewNote: notes[`objective:${objective.id}`] ?? "",
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Objective approval failed.");
      setNotice(`Verified objective: ${objective.objective_key}`);
      setNotes((current) => ({ ...current, [`objective:${objective.id}`]: "" }));
      setConfirmed((current) => ({ ...current, [`objective:${objective.id}`]: false }));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Objective approval failed.");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil((payload?.count ?? 0) / (payload?.pageSize ?? 25)));

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-6 p-4 pb-12 md:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary)]">
            <ShieldCheck size={15} /> Admin · Evidence governance
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)] md:text-3xl">Curriculum review</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted-foreground)]">
            Review extracted requirements against the cited Cambridge source before approving them for grounded lesson generation.
            Approval records your identity, timestamp, source locator and review note.
          </p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)] disabled:opacity-50">
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-300/50 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</div>}

      <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--muted-foreground)]">\n        <div className="font-semibold text-[var(--foreground)]">Source revision under review</div>\n        <div className="mt-1 break-all">Document ID: {payload?.version?.source_document_id ?? "not linked"}</div>\n        <div className="mt-1 break-all">SHA-256: {payload?.version?.document_hash ?? "not recorded"}</div>\n        <p className="mt-2">A source hash identifies the exact PDF revision. Evidence from another revision must be reconciled before approval.</p>\n      </section>\n\n      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Draft knowledge" value={payload?.count ?? "—"} detail="Records in this review queue" />
        <Stat label="Draft objectives" value={payload?.objectiveCount ?? "—"} detail="Objective-level review queue" />
        <Stat label="Coverage dimensions" value={coverageSummary.total || "—"} detail="Tracked against the syllabus" />
        <Stat label="Evidence mapped" value={coverageSummary.mapped || "—"} detail="Has a source locator or linked record" />
        <Stat label="Still missing" value={coverageSummary.missing || "—"} detail="Needs additional authoritative evidence" />
      </section>

      <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-[var(--foreground)]">Coverage tracker</h2>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">Evidence presence is not the same as verified syllabus coverage.</p>
          </div>
          <span className="rounded-full border border-[var(--card-border)] px-3 py-1 text-xs text-[var(--muted-foreground)]">
            Cambridge 9618 · 2027–2029 · {payload?.version?.status ?? "loading"}
          </span>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {(payload?.coverage ?? []).map((item) => {
            const key = `coverage:${item.dimension}`;
            const note = notes[key] ?? "";
            const sourcePages = Array.isArray(item.evidence?.sourcePages) ? item.evidence.sourcePages : [];
            const sourceSections = Array.isArray(item.evidence?.sourceSections) ? item.evidence.sourceSections : [];
            const physicalPdfPage = (item.linkedKnowledge ?? []).map((record) => Number(record.provenance?.pdfPage)).find((value) => Number.isInteger(value) && value > 0);
            const hasLocator = (Array.isArray(item.evidence?.sourcePages) && item.evidence.sourcePages.some((page: number) => Number.isInteger(page) && page > 0))
              || (Array.isArray(item.evidence?.sourceSections) && item.evidence.sourceSections.length > 0);
            const hasKnowledgeLinks = Array.isArray(item.evidence?.knowledgeKeys) && item.evidence.knowledgeKeys.length > 0;
            const blockedScope = ["availability_confirmed_content_not_ingested", "grade_scale_present_threshold_values_not_in_syllabus"].includes(item.evidence?.evidenceScope);
            const canReview = (item.status === "draft" || item.status === "partial") && hasLocator && hasKnowledgeLinks && !blockedScope;
            return (
              <div key={item.dimension} className="min-w-0 rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-[var(--foreground)]">{humanize(item.dimension)}</span>
                  <span className={statusClass(item.status)}>{item.status}</span>
                </div>
                {sourcePages.length > 0 && (
                  <div className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                    Printed pages {sourcePages.join(", ")}
                    {physicalPdfPage ? <> · <a href={`${SOURCE_URL}#page=${physicalPdfPage}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[var(--primary)]">open PDF page {physicalPdfPage} <ExternalLink size={11} /></a></> : " · physical PDF page not recorded"}
                  </div>
                )}
                {sourceSections.length > 0 && <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">Sections {sourceSections.join(", ")}</p>}
                {item.notes && <p className="mt-1 line-clamp-3 text-[11px] text-[var(--muted-foreground)]">{item.notes}</p>}
                {(item.linkedKnowledge ?? []).length > 0 && (
                  <div className="mt-2 space-y-2">
                    {(item.linkedKnowledge ?? []).map((record) => (
                      <details key={record.knowledge_key} className="rounded-lg border border-[var(--card-border)] bg-[var(--surface)] px-2.5 py-2">
                        <summary className="cursor-pointer text-[10px] font-semibold text-[var(--primary)]">{record.title} · {record.kind} · p. {record.provenance?.sourcePage ?? "—"}</summary>
                        <p className="mt-2 whitespace-pre-wrap text-[10px] leading-5 text-[var(--foreground)]">{record.content}</p>
                      </details>
                    ))}
                  </div>
                )}
                {!canReview && (item.status === "draft" || item.status === "partial") && <p className="mt-2 text-[10px] text-amber-700 dark:text-amber-300">Awaiting traceable source evidence or missing authoritative material. This dimension cannot yet be approved.</p>}
                {canReview && (
                  <div className="mt-2 space-y-2 border-t border-[var(--card-border)] pt-2">
                    <label className="flex items-start gap-1.5 text-[10px] leading-4 text-[var(--foreground)]">
                      <input type="checkbox" checked={confirmed[key] === true} onChange={(event) => setConfirmed((current) => ({ ...current, [key]: event.target.checked }))} className="mt-0.5 accent-[var(--primary)]" />
                      I checked this dimension's evidence against the source.
                    </label>
                    <textarea value={note} onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))} rows={2} placeholder="What did you verify?" className="w-full rounded-lg border border-[var(--card-border)] bg-[var(--surface)] px-2 py-1.5 text-[10px] text-[var(--foreground)]" />
                    <button onClick={() => void approveCoverage(item.dimension)} disabled={busyId === key || !confirmed[key] || note.trim().length < 12} className="w-full rounded-lg bg-[var(--primary)] px-2 py-2 text-[10px] font-bold text-white disabled:opacity-40">
                      {busyId === key ? "Saving…" : "Verify dimension"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--foreground)]">Objective review queue</h2>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">{payload?.objectiveCount ?? 0} draft objectives. Parent objectives cite grouped child sections, so review every listed section before approval.</p>
        </div>
        {(payload?.objectives ?? []).length === 0 ? (
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted-foreground)]">No draft objectives remain in this queue.</div>
        ) : (
          <div className="space-y-3">
            {(payload?.objectives ?? []).map((objective) => {
              const key = `objective:${objective.id}`;
              const provenance = objective.provenance ?? {};
              const sourceSections = Array.isArray(provenance.sourceSections) ? provenance.sourceSections : [];
              const sourcePages = Array.isArray(provenance.sourcePages) ? provenance.sourcePages : [];
              const singleSection = provenance.sourceSection;
              const singlePage = provenance.sourcePage;
              const groupedParent = provenance.mappingStatus === "parent-section-group-linked" || provenance.mappingMethod === "grouped from detailed child objectives; not a direct syllabus quotation";
              // In this Cambridge 2027–2029 PDF, printed page labels are one
              // greater than the physical PDF page index (the PDF has an
              // unnumbered opening page). Prefer explicit physical provenance.
              const printedPageForLink = Number(singlePage ?? sourcePages[0]);
              const physicalPdfPage = Number.isInteger(Number(provenance.pdfPage)) && Number(provenance.pdfPage) > 0
                ? Number(provenance.pdfPage)
                : Number.isInteger(printedPageForLink) && printedPageForLink > 1
                  ? printedPageForLink - 1
                  : null;
              const locators = sourceSections.length
                ? sourceSections.map((section: string, index: number) => `${section} (printed p. ${sourcePages[index] ?? "?"})`).join(", ")
                : singleSection ? `${singleSection} (printed p. ${singlePage ?? "?"})` : `PDF page ${provenance.pdfPage ?? "not recorded"}`;
              const note = notes[key] ?? "";
              return (
                <article key={objective.id} className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">{objective.objective_key}</span>
                    {physicalPdfPage
                      ? <a href={`${SOURCE_URL}#page=${physicalPdfPage}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">Open PDF page {physicalPdfPage}{printedPageForLink > 0 ? ` · printed p. ${printedPageForLink}` : ""} <ExternalLink size={12} /></a>
                      : <span className="text-xs text-[var(--muted-foreground)]">Physical PDF page not recorded; use the printed-page locator below.</span>}
                  </div>
                  <h3 className="mt-2 font-semibold text-[var(--foreground)]">{objective.title}</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted-foreground)]">{objective.description}</p>
                  <p className="mt-3 text-xs text-[var(--muted-foreground)]">Mapped source: {locators}</p>
                  {groupedParent ? <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-800 dark:text-amber-200"><strong>Navigation summary only.</strong> This grouped parent is not a direct syllabus objective and cannot be approved. Review the detailed child objectives instead.</div> : (
                  <div className="mt-4 space-y-3 border-t border-[var(--card-border)] pt-3">
                    <label className="flex items-start gap-2 text-xs leading-5 text-[var(--foreground)]">
                      <input type="checkbox" checked={confirmed[key] === true} onChange={(event) => setConfirmed((current) => ({ ...current, [key]: event.target.checked }))} className="mt-1 accent-[var(--primary)]" />
                      I checked the objective against every cited Cambridge source section/page and confirmed its meaning and scope.
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <textarea value={note} onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))} placeholder="Record exactly what you checked, including each grouped section." rows={2} className="min-h-16 flex-1 resize-y rounded-xl border border-[var(--card-border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-[var(--primary)]" />
                      <button onClick={() => void approveObjective(objective)} disabled={busyId === objective.id || !confirmed[key] || note.trim().length < 12} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:self-stretch">
                        <CheckCircle2 size={15} /> {busyId === objective.id ? "Saving…" : "Verify objective"}
                      </button>
                    </div>
                  </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--foreground)]">Knowledge evidence queue</h2>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">{payload?.count ?? 0} draft records · approve individually after checking the cited source.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(0); }}
              placeholder="Search titles…"
              aria-label="Search curriculum records"
              className="h-10 w-48 rounded-xl border border-[var(--card-border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
            />
            <select
              value={kind}
              onChange={(event) => { setKind(event.target.value); setPage(0); }}
              aria-label="Filter by knowledge kind"
              className="h-10 rounded-xl border border-[var(--card-border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
            >
              <option value="">All kinds</option>
              {KIND_OPTIONS.map((option) => <option key={option} value={option}>{humanize(option)}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted-foreground)]">Loading source evidence…</div>
        ) : !payload?.knowledge.length ? (
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-8 text-center">
            <FileCheck2 className="mx-auto mb-3 text-[var(--primary)]" size={26} />
            <p className="font-semibold text-[var(--foreground)]">No draft records in this view</p>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">Change the filter or move to another page.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {payload.knowledge.map((record) => {
              const pageNumber = record.provenance?.sourcePage ?? record.provenance?.pdfPage;
              const physicalPage = record.provenance?.pdfPage;
              const note = notes[record.id] ?? "";
              const isBusy = busyId === record.id;
              return (
                <article key={record.id} className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--surface)]">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--card-border)] px-4 py-4">
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[var(--primary-glow)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--primary)]">{humanize(record.kind)}</span>
                        <span className="text-[11px] text-[var(--muted-foreground)]">{record.knowledge_key}</span>
                      </div>
                      <h3 className="text-base font-semibold text-[var(--foreground)]">{record.title}</h3>
                    </div>
                    <a href={`${SOURCE_URL}#page=${physicalPage ?? pageNumber ?? 1}`} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--card-border)] px-3 py-2 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)]">
                      Source p. {pageNumber ?? "—"} <ExternalLink size={13} />
                    </a>
                  </div>

                  <details className="group">
                    <summary className="cursor-pointer list-none px-4 py-3 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--surface-2)]">
                      Show extracted source text <span className="ml-1 text-[var(--muted-foreground)] group-open:hidden">+</span><span className="ml-1 hidden text-[var(--muted-foreground)] group-open:inline">−</span>
                    </summary>
                    <div className="border-t border-[var(--card-border)] bg-[var(--surface-2)] px-4 py-4">
                      <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-6 text-[var(--foreground)]">{record.content}</pre>
                    </div>
                  </details>

                  <div className="space-y-3 border-t border-[var(--card-border)] px-4 py-4">
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
                      <span>Mapping: {record.provenance?.mappingStatus ?? "unmapped"}</span>
                      <span>PDF page: {physicalPage ?? "not recorded"}</span>
                      <span>Printed page: {record.provenance?.sourcePage ?? "not recorded"}</span>
                      <span>Section: {record.provenance?.sourceSection ?? "page-level"}</span>\n                      <span>Source hash: {typeof record.provenance?.documentHash === "string" ? `${record.provenance.documentHash.slice(0, 12)}…` : "not recorded"}</span>
                    </div>
                    <label className="flex items-start gap-2 text-xs leading-5 text-[var(--foreground)]">
                      <input
                        type="checkbox"
                        checked={confirmed[record.id] === true}
                        onChange={(event) => setConfirmed((current) => ({ ...current, [record.id]: event.target.checked }))}
                        className="mt-1 accent-[var(--primary)]"
                      />
                      I checked this record against the cited Cambridge source and confirmed the wording and scope.
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <textarea
                        value={note}
                        onChange={(event) => setNotes((current) => ({ ...current, [record.id]: event.target.value }))}
                        placeholder="Review note: what did you compare or confirm?"
                        rows={2}
                        className="min-h-16 flex-1 resize-y rounded-xl border border-[var(--card-border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                      />
                      <button
                        onClick={() => void approve(record)}
                        disabled={isBusy || !confirmed[record.id] || note.trim().length < 12}
                        className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:self-stretch"
                      >
                        <CheckCircle2 size={15} /> {isBusy ? "Saving…" : "Verify evidence"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between rounded-xl border border-[var(--card-border)] bg-[var(--surface)] px-3 py-2">
          <button onClick={() => setPage((current) => Math.max(0, current - 1))} disabled={page === 0 || loading} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)] disabled:opacity-40">
            <ChevronLeft size={15} /> Previous
          </button>
          <span className="text-xs text-[var(--muted-foreground)]">Page {page + 1} of {totalPages}</span>
          <button onClick={() => setPage((current) => current + 1)} disabled={loading || (page + 1) >= totalPages} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)] disabled:opacity-40">
            Next <ChevronRight size={15} />
          </button>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: number | string; detail: string }) {
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4">
      <p className="text-xs text-[var(--muted-foreground)]">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-[var(--foreground)]">{value}</p>
      <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">{detail}</p>
    </div>
  );
}

function humanize(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusClass(status: string) {
  if (status === "verified" || status === "not_applicable") return "rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300";
  if (status === "missing") return "rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300";
  return "rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300";
}
