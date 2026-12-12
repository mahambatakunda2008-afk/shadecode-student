"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type SourceRecord = {
  id: string;
  kind: string;
  knowledge_key: string;
  title: string;
  content: string;
  objective_keys?: string[] | null;
  provenance?: Record<string, unknown> | null;
};
type WorkItem = {
  curriculum_version_id: string;
  board_id: string;
  qualification_id: string;
  level: string | null;
  syllabus_id: string;
  syllabus_version: string;
  subject_id: string;
  topic_key: string;
  display_title: string;
  knowledge_record_count: number;
  approved_lesson_count: number;
  draft_lesson_count: number;
  in_review_lesson_count: number;
  source_records: SourceRecord[];
};
type Asset = {
  id: string;
  curriculum_version_id: string;
  asset_key: string;
  asset_version: number;
  asset_type: string;
  title: string;
  subject_id: string;
  topic_key: string;
  objective_keys: string[];
  content: unknown;
  provenance: Record<string, unknown>;
  quality_checks: Record<string, unknown>;
  review_status: string;
  updated_at: string;
};

const CHECKS = [
  ["syllabus_checked", "Checked against the exact syllabus"],
  ["factual_accuracy_checked", "Checked factual accuracy and explanations"],
  ["assessment_checked", "Checked questions, answers and exam alignment"],
  ["accessibility_checked", "Checked accessibility and low-data presentation"],
] as const;

async function readJson(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || "The request could not be completed.");
  return data;
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);
}

export default function LearningAssetEditorPage() {
  const [workItems, setWorkItems] = useState<WorkItem[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selectedWork, setSelectedWork] = useState("");
  const [selectedAsset, setSelectedAsset] = useState("");
  const [status, setStatus] = useState<"draft" | "in_review">("draft");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [title, setTitle] = useState("");
  const [contentText, setContentText] = useState("[]");
  const [reviewNotes, setReviewNotes] = useState("");
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [queue, drafts, review] = await Promise.all([
        fetch("/api/library/editor?status=work_queue", { cache: "no-store" }).then(readJson),
        fetch("/api/library/editor?status=draft", { cache: "no-store" }).then(readJson),
        fetch("/api/library/editor?status=in_review", { cache: "no-store" }).then(readJson),
      ]);
      setWorkItems(queue.work_items ?? []);
      setAssets([...(drafts.assets ?? []), ...(review.assets ?? [])]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load the editorial workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const subjects = useMemo(() => [...new Set(workItems.map((item) => item.subject_id))].sort(), [workItems]);
  const visibleWork = useMemo(() => workItems
    .filter((item) => subjectFilter === "all" || item.subject_id === subjectFilter)
    .sort((a, b) => a.subject_id.localeCompare(b.subject_id) || a.topic_key.localeCompare(b.topic_key)), [workItems, subjectFilter]);
  const activeWork = workItems.find((item) => selectedWork === workKey(item)) ?? null;
  const activeAsset = assets.find((asset) => asset.id === selectedAsset) ?? null;

  function workKey(item: WorkItem) {
    return item.curriculum_version_id + "::" + item.topic_key;
  }

  function selectAsset(asset: Asset) {
    setSelectedAsset(asset.id);
    setSelectedWork("");
    setTitle(asset.title);
    setContentText(JSON.stringify(asset.content ?? [], null, 2));
    setReviewNotes(Array.isArray(asset.quality_checks?.review_notes) ? (asset.quality_checks.review_notes as string[]).join("\n") : "");
    const quality = asset.quality_checks ?? {};
    setChecks(Object.fromEntries(CHECKS.map(([key]) => [key, quality[key] === true])));
    setError("");
    setNotice("");
  }

  function selectWork(item: WorkItem) {
    setSelectedWork(workKey(item));
    setSelectedAsset("");
    setTitle(item.display_title || item.topic_key);
    setContentText("[]");
    setReviewNotes("");
    setChecks({});
    setError("");
    setNotice("");
  }

  async function createDraft() {
    if (!activeWork) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const sourceRecords = activeWork.source_records ?? [];
      const sourceKeys = sourceRecords.map((record) => record.knowledge_key).filter(Boolean);
      const sourceReference = sourceRecords.map((record) => {
        const provenance = record.provenance ?? {};
        return typeof provenance.source_reference === "string" ? provenance.source_reference
          : typeof provenance.sourceUrl === "string" ? provenance.sourceUrl : "";
      }).find(Boolean);
      if (!sourceKeys.length || !sourceReference) throw new Error("This topic has no usable verified source keys and source reference. Resolve its provenance before creating a lesson.");
      const body = {
        curriculum_version_id: activeWork.curriculum_version_id,
        asset_key: slug(activeWork.subject_id + "-" + activeWork.topic_key + "-lesson"),
        asset_version: 1,
        asset_type: "lesson",
        title: title.trim() || activeWork.display_title || activeWork.topic_key,
        subject_id: activeWork.subject_id,
        topic_key: activeWork.topic_key,
        source_knowledge_keys: sourceKeys,
        content: [],
        provenance: { source_reference: sourceReference },
        quality_checks: { syllabus_checked: false, factual_accuracy_checked: false, assessment_checked: false, accessibility_checked: false, review_notes: [] },
      };
      const result = await fetch("/api/library/editor", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }).then(readJson);
      setNotice("Private draft created. It is not visible to learners.");
      await load();
      if (result.asset) selectAsset(result.asset);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Draft creation failed.");
    } finally { setBusy(false); }
  }

  async function saveAsset(nextStatus?: "draft" | "in_review" | "approved") {
    if (!activeAsset) return;
    setBusy(true); setError(""); setNotice("");
    try {
      let parsedContent: unknown;
      try { parsedContent = JSON.parse(contentText); } catch { throw new Error("Lesson content must be valid JSON."); }
      if (!Array.isArray(parsedContent) && (!parsedContent || typeof parsedContent !== "object")) {
        throw new Error("Lesson content must be a JSON object or array.");
      }
      const qualityChecks = {
        ...activeAsset.quality_checks,
        ...checks,
        review_notes: reviewNotes.split("\n").map((line) => line.trim()).filter(Boolean),
      };
      const body: Record<string, unknown> = {
        id: activeAsset.id, title: title.trim(), content: parsedContent, quality_checks: qualityChecks,
      };
      if (nextStatus) body.review_status = nextStatus;
      const result = await fetch("/api/library/editor", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }).then(readJson);
      setNotice(nextStatus === "approved" ? "Lesson approved and published." : nextStatus === "in_review" ? "Draft moved to review. It remains hidden from learners." : "Draft saved.");
      await load();
      if (result.asset) selectAsset(result.asset);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the lesson.");
    } finally { setBusy(false); }
  }

  const canApprove = CHECKS.every(([key]) => checks[key]) && reviewNotes.split("\n").some((line) => line.trim().length >= 12)
    && typeof activeAsset?.provenance?.source_reference === "string"
    && String(activeAsset.provenance.source_reference).trim().length >= 8;

  return (
    <main className="mx-auto w-full max-w-[1500px] space-y-6 p-4 pb-16 md:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary)]">Shadecode Student · Internal</p>
          <h1 className="mt-2 text-2xl font-bold text-[var(--foreground)] md:text-3xl">Learning asset editor</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted-foreground)]">Create syllabus-linked lesson drafts, author and review them, then publish only after a human quality check. Drafts and in-review assets stay out of the learner catalogue.</p>
        </div>
        <button onClick={() => void load()} disabled={loading || busy} className="rounded-xl border border-[var(--card-border)] px-4 py-2 text-sm font-semibold disabled:opacity-50">Refresh workspace</button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</div>}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-4"><p className="text-xs text-[var(--muted-foreground)]">Verified topic work items</p><p className="mt-1 text-2xl font-bold">{workItems.length}</p></div>
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-4"><p className="text-xs text-[var(--muted-foreground)]">Private drafts</p><p className="mt-1 text-2xl font-bold">{assets.filter((asset) => asset.review_status === "draft").length}</p></div>
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--surface)] p-4"><p className="text-xs text-[var(--muted-foreground)]">Awaiting review</p><p className="mt-1 text-2xl font-bold">{assets.filter((asset) => asset.review_status === "in_review").length}</p></div>
      </section>

      {loading ? <p className="text-sm text-[var(--muted-foreground)]">Loading editorial workspace…</p> : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.5fr)]">
          <aside className="space-y-5">
            <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Syllabus work queue</h2>
                <select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs">
                  <option value="all">All subjects</option>
                  {subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
                </select>
              </div>
              <div className="mt-3 max-h-[650px] space-y-2 overflow-auto">
                {visibleWork.map((item) => {
                  const key = workKey(item);
                  return <button key={key} onClick={() => selectWork(item)} className={"w-full rounded-xl border p-3 text-left " + (selectedWork === key ? "border-[var(--primary)] bg-[var(--primary)]/10" : "border-[var(--card-border)] bg-[var(--surface-2)] hover:border-[var(--primary)]/50")}>
                    <div className="flex items-start justify-between gap-2"><span className="text-xs font-semibold uppercase text-[var(--primary)]">{item.subject_id}</span><span className="text-[10px] text-[var(--muted-foreground)]">{item.syllabus_version}</span></div>
                    <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">{item.display_title || item.topic_key}</p>
                    <p className="mt-1 break-all text-[10px] text-[var(--muted-foreground)]">{item.topic_key}</p>
                    <p className="mt-2 text-[11px] text-[var(--muted-foreground)]">{item.knowledge_record_count} verified records · {item.draft_lesson_count} drafts · {item.in_review_lesson_count} in review · {item.approved_lesson_count} published</p>
                  </button>;
                })}
                {visibleWork.length === 0 && <p className="p-3 text-sm text-[var(--muted-foreground)]">No work items found for this filter.</p>}
              </div>
            </section>
            <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4">
              <h2 className="font-semibold">Existing drafts and reviews</h2>
              <div className="mt-3 space-y-2">
                {assets.map((asset) => <button key={asset.id} onClick={() => selectAsset(asset)} className={"w-full rounded-xl border p-3 text-left " + (selectedAsset === asset.id ? "border-[var(--primary)] bg-[var(--primary)]/10" : "border-[var(--card-border)] bg-[var(--surface-2)]")}>
                  <p className="text-sm font-semibold">{asset.title}</p>
                  <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">{asset.subject_id} · {asset.topic_key}</p>
                  <p className="mt-1 text-[10px] font-semibold uppercase text-[var(--primary)]">{asset.review_status} · v{asset.asset_version}</p>
                </button>)}
                {assets.length === 0 && <p className="text-sm text-[var(--muted-foreground)]">No private drafts or reviews yet.</p>}
              </div>
            </section>
          </aside>

          <section className="min-w-0 rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-4 md:p-5">
            {activeWork && !activeAsset ? <>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">New private lesson draft</p>
              <h2 className="mt-1 text-xl font-bold">{activeWork.display_title || activeWork.topic_key}</h2>
              <p className="mt-2 text-xs text-[var(--muted-foreground)]">{activeWork.syllabus_id} · {activeWork.syllabus_version} · {activeWork.subject_id} · {activeWork.knowledge_record_count} verified source records</p>
              <label className="mt-5 block text-sm font-medium">Lesson title<input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3 py-2" /></label>
              <div className="mt-4 rounded-xl bg-[var(--surface-2)] p-3 text-xs leading-5 text-[var(--muted-foreground)]">The draft will inherit objective keys and source provenance only from verified records attached to this exact topic. Lesson content starts empty. Nothing is published automatically.</div>
              <button onClick={() => void createDraft()} disabled={busy} className="mt-4 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Creating…" : "Create private draft"}</button>
            </> : activeAsset ? <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">{activeAsset.review_status} · {activeAsset.asset_type}</p><h2 className="mt-1 text-xl font-bold">Edit lesson asset</h2><p className="mt-1 break-all text-[11px] text-[var(--muted-foreground)]">{activeAsset.subject_id} · {activeAsset.topic_key} · {activeAsset.asset_key}</p></div>
                <span className="rounded-full border border-[var(--card-border)] px-3 py-1 text-xs">v{activeAsset.asset_version}</span>
              </div>
              <label className="mt-5 block text-sm font-medium">Lesson title<input value={title} onChange={(event) => setTitle(event.target.value)} disabled={!["draft", "in_review"].includes(activeAsset.review_status)} className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] px-3 py-2 disabled:opacity-60" /></label>
              <label className="mt-4 block text-sm font-medium">Lesson blocks / content (JSON)<textarea value={contentText} onChange={(event) => setContentText(event.target.value)} rows={18} spellCheck={false} disabled={!["draft", "in_review"].includes(activeAsset.review_status)} className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-3 font-mono text-xs leading-5 disabled:opacity-60" /></label>
              <div className="mt-3 rounded-xl border border-[var(--card-border)] p-3"><p className="text-xs font-semibold">Verified source reference</p><p className="mt-1 break-all text-xs text-[var(--muted-foreground)]">{String(activeAsset.provenance?.source_reference ?? "No source reference recorded")}</p><p className="mt-2 text-[11px] text-[var(--muted-foreground)]">Source knowledge keys: {Array.isArray(activeAsset.provenance?.source_knowledge_keys) ? (activeAsset.provenance.source_knowledge_keys as string[]).join(", ") : "not linked"}</p></div>
              {["draft", "in_review"].includes(activeAsset.review_status) && <>
                <div className="mt-5"><h3 className="font-semibold">Human review checklist</h3><p className="mt-1 text-xs text-[var(--muted-foreground)]">Tick each item only after actually completing that check.</p>
                  <div className="mt-3 space-y-2">{CHECKS.map(([key, label]) => <label key={key} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checks[key] === true} onChange={(event) => setChecks((current) => ({ ...current, [key]: event.target.checked }))} className="mt-1" />{label}</label>)}</div>
                </div>
                <label className="mt-4 block text-sm font-medium">Review notes, one per line<textarea value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} rows={3} placeholder="Record what you checked, any corrections, and the evidence used." className="mt-1 w-full rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-3 text-sm" /></label>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button onClick={() => void saveAsset()} disabled={busy} className="rounded-xl border border-[var(--card-border)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Save draft</button>
                  <button onClick={() => void saveAsset("in_review")} disabled={busy} className="rounded-xl border border-[var(--card-border)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Move to review</button>
                  <button onClick={() => void saveAsset("approved")} disabled={busy || !canApprove} className="rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">Approve and publish</button>
                </div>
                {!canApprove && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Publishing stays locked until all four checks, a valid source reference and a substantive review note are present.</p>}
              </>}
              {!["draft", "in_review"].includes(activeAsset.review_status) && <p className="mt-4 text-sm text-[var(--muted-foreground)]">This asset is read-only in this editor. Create a new version for substantive changes.</p>}
            </> : <div className="flex min-h-[320px] items-center justify-center rounded-xl border border-dashed border-[var(--card-border)] p-8 text-center"><div><h2 className="font-semibold">Choose a syllabus topic or existing draft</h2><p className="mt-2 max-w-md text-sm text-[var(--muted-foreground)]">Start from a verified topic in the work queue, or continue editing a private draft.</p></div></div>}
          </section>
        </div>
      )}
    </main>
  );
}
