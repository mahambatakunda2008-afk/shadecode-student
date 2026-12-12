"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";

type MappingSuggestion = {
  knowledge_key: string;
  title: string;
  topic_key: string | null;
  kind: string;
  objective_keys: string[];
  match_basis: string;
  review_required: boolean;
};

type WorkQueueItem = {
  curriculum_version_id: string;
  subject_id: string;
  syllabus_id: string;
  syllabus_version: string;
  topic_key: string;
  display_title: string;
  knowledge_keys: string[];
  source_records: Array<{
    knowledge_key: string;
    objective_keys?: string[];
    provenance?: { sourceUrl?: string; source_reference?: string };
  }>;
  knowledge_record_count: number;
  learning_outcome_count: number;
  content_scope_count: number;
  lesson_asset_count: number;
  approved_lesson_count: number;
};

type LearningAsset = {
  id: string;
  title: string;
  subject_id: string;
  topic_key: string;
  asset_type: string;
  review_status: string;
  content: unknown;
  provenance: Record<string, unknown> & { mapping_suggestions?: MappingSuggestion[] };
  quality_checks: Record<string, unknown>;
  updated_at: string;
};

const fieldStyle: CSSProperties = {
  width: "100%", padding: "10px 12px", borderRadius: 10,
  border: "1px solid var(--card-border)", background: "var(--surface-2)",
  color: "var(--foreground)", fontSize: 13,
};
const labelStyle: CSSProperties = {
  display: "block", fontSize: 12, fontWeight: 600,
  color: "var(--muted-foreground)", marginBottom: 6,
};

export default function AdminLearningAssetsPage() {
  const [assets, setAssets] = useState<LearningAsset[]>([]);
  const [workItems, setWorkItems] = useState<WorkQueueItem[]>([]);
  const [creatingFrom, setCreatingFrom] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [title, setTitle] = useState("");
  const [topicKey, setTopicKey] = useState("");
  const [contentText, setContentText] = useState("[]");
  const [provenanceText, setProvenanceText] = useState("{}");
  const [qualityText, setQualityText] = useState("{}");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const selected = useMemo(() => assets.find((asset) => asset.id === selectedId) ?? null, [assets, selectedId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [draftResponse, reviewResponse, workResponse] = await Promise.all([
        fetch("/api/library/editor?status=draft", { cache: "no-store" }),
        fetch("/api/library/editor?status=in_review", { cache: "no-store" }),
        fetch("/api/library/editor?status=work_queue", { cache: "no-store" }),
      ]);
      const [draftData, reviewData, workData] = await Promise.all([
        draftResponse.json(), reviewResponse.json(), workResponse.json(),
      ]);
      if (!draftResponse.ok) throw new Error(draftData.error || "Editorial queue unavailable.");
      if (!reviewResponse.ok) throw new Error(reviewData.error || "Review queue unavailable.");
      if (!workResponse.ok) throw new Error(workData.error || "Syllabus authoring queue unavailable.");
      const all = [...(draftData.assets ?? []), ...(reviewData.assets ?? [])] as LearningAsset[];
      setWorkItems((workData.work_items ?? []) as WorkQueueItem[]);
      setAssets(all);
      setSelectedId((current) => all.some((asset) => asset.id === current) ? current : all[0]?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Editorial queue unavailable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!selected) return;
    setTitle(selected.title);
    setTopicKey(selected.topic_key);
    setContentText(JSON.stringify(selected.content, null, 2));
    setProvenanceText(JSON.stringify(selected.provenance ?? {}, null, 2));
    setQualityText(JSON.stringify(selected.quality_checks ?? {}, null, 2));
    setMessage("");
  }, [selectedId, selected]);

  const createDraftFromWorkItem = async (item: WorkQueueItem) => {
    setCreatingFrom(item.topic_key);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/library/editor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          curriculum_version_id: item.curriculum_version_id,
          asset_key: `syllabus-${item.topic_key.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          asset_type: "lesson",
          title: item.display_title,
          subject_id: item.subject_id,
          topic_key: item.topic_key,
          source_knowledge_keys: item.knowledge_keys,
          content: [],
          provenance: {
            source_reference: item.source_records.find((record) =>
              record.provenance?.sourceUrl || record.provenance?.source_reference
            )?.provenance?.sourceUrl ??
              item.source_records.find((record => record.provenance?.source_reference))?.provenance?.source_reference ??
              "Verified curriculum knowledge records",
            mapping_status: "exact_verified_topic_key",
            syllabus_id: item.syllabus_id,
            syllabus_version: item.syllabus_version,
          },
          quality_checks: {
            syllabus_checked: false,
            factual_accuracy_checked: false,
            assessment_checked: false,
            accessibility_checked: false,
            review_notes: [],
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create syllabus lesson draft.");
      setMessage("A private lesson draft has been created from this verified syllabus topic. Add teaching content and review it before publication.");
      await load();
      setSelectedId(data.asset.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create syllabus lesson draft.");
    } finally {
      setCreatingFrom("");
    }
  };

  const save = async (reviewStatus?: "draft" | "in_review" | "approved") => {
    if (!selected) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const content = JSON.parse(contentText);
      const provenance = JSON.parse(provenanceText);
      const quality_checks = JSON.parse(qualityText);
      const response = await fetch("/api/library/editor", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selected.id, title, topic_key: topicKey, content,
          provenance, quality_checks,
          ...(reviewStatus ? { review_status: reviewStatus } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save this asset.");
      setMessage(reviewStatus === "approved" ? "Published. It is now eligible for learner provisioning." :
        reviewStatus === "in_review" ? "Saved and moved to editorial review." : "Draft saved.");
      await load();
      setSelectedId(selected.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this asset. Check the JSON fields.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", padding: 20 }}>
      <div style={{ maxWidth: 1120, margin: "0 auto" }}>
        <header style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
          <div>
            <h1 style={{ fontSize: 21, fontWeight: 750, margin: 0, color: "var(--foreground)" }}>Learning asset review</h1>
            <p style={{ fontSize: 13, color: "var(--muted-foreground)", marginTop: 6 }}>
              Imported lessons stay private until syllabus, accuracy, assessment and accessibility checks are recorded.
            </p>
          </div>
          <button onClick={() => void load()} disabled={loading || saving} style={{ ...fieldStyle, width: "auto", cursor: "pointer" }}>Refresh queue</button>
        </header>

        {error && <div role="alert" style={{ margin: "14px 0", padding: 12, borderRadius: 10, color: "var(--danger)", background: "var(--danger-soft)", fontSize: 13 }}>{error}</div>}
        {message && <div role="status" style={{ margin: "14px 0", padding: 12, borderRadius: 10, color: "var(--success)", background: "var(--surface-2)", fontSize: 13 }}>{message}</div>}

        <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 0.8fr) minmax(0, 2fr)", gap: 16, marginTop: 16 }}>
          <aside style={{ border: "1px solid var(--card-border)", borderRadius: 14, padding: 12, background: "var(--surface-1)", maxHeight: "75vh", overflowY: "auto" }}>
            <div style={{ fontSize: 12, color: "var(--muted-foreground)", marginBottom: 10 }}>{loading ? "Loading…" : `${assets.length} draft / review assets`}</div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--foreground)", margin: "12px 0 8px" }}>Verified syllabus work queue ({workItems.length})</div>
            <p style={{ fontSize: 11, color: "var(--muted-foreground)", margin: "0 0 8px" }}>Start a private lesson draft for an exact syllabus topic. No lesson is published automatically.</p>
            {workItems.filter((item) => item.approved_lesson_count === 0).map((item) => (
              <div key={`${item.curriculum_version_id}-${item.topic_key}`} style={{ padding: 8, marginBottom: 6, border: "1px solid var(--card-border)", borderRadius: 9 }}>
                <div style={{ fontSize: 11, fontWeight: 650, color: "var(--foreground)" }}>{item.display_title}</div>
                <div style={{ fontSize: 10, color: "var(--muted-foreground)", marginTop: 3 }}>{item.subject_id} · {item.topic_key} · {item.learning_outcome_count} outcomes · {item.content_scope_count} scope records</div>
                <button disabled={Boolean(creatingFrom) || saving} onClick={() => void createDraftFromWorkItem(item)} style={{ ...fieldStyle, marginTop: 7, padding: "6px 8px", fontSize: 11, cursor: "pointer" }}>
                  {creatingFrom === item.topic_key ? "Creating…" : item.lesson_asset_count > 0 ? "Create another draft" : "Start lesson draft"}
                </button>
              </div>
            ))}
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--foreground)", margin: "16px 0 8px" }}>Drafts and reviews</div>
            {assets.map((asset) => (
              <button key={asset.id} onClick={() => setSelectedId(asset.id)} style={{
                display: "block", width: "100%", textAlign: "left", padding: 10, marginBottom: 6,
                borderRadius: 9, border: asset.id === selectedId ? "1px solid var(--primary)" : "1px solid var(--card-border)",
                background: asset.id === selectedId ? "var(--surface-2)" : "transparent",
                color: "var(--foreground)", cursor: "pointer",
              }}>
                <span style={{ display: "block", fontSize: 12, fontWeight: 650 }}>{asset.title}</span>
                <span style={{ display: "block", fontSize: 11, color: "var(--muted-foreground)", marginTop: 4 }}>{asset.subject_id} · {asset.review_status}</span>
              </button>
            ))}
            {!loading && assets.length === 0 && <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>No draft assets in the queue.</p>}
          </aside>

          <section style={{ border: "1px solid var(--card-border)", borderRadius: 14, padding: 16, background: "var(--surface-1)", minWidth: 0 }}>
            {!selected ? <p style={{ fontSize: 13, color: "var(--muted-foreground)" }}>Select a lesson to review.</p> : <>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
                <div><div style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{selected.subject_id} · {selected.asset_type} · {selected.review_status}</div><div style={{ fontSize: 11, color: "var(--muted-foreground)", marginTop: 3 }}>Asset ID: {selected.id}</div></div>
              </div>
              {Array.isArray(selected.provenance.mapping_suggestions) && selected.provenance.mapping_suggestions.length > 0 && (
                <div style={{ marginBottom: 14, padding: 12, border: "1px solid var(--card-border)", borderRadius: 10, background: "var(--surface-2)" }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--foreground)" }}>Syllabus mapping candidates</div>
                  <p style={{ fontSize: 11, color: "var(--muted-foreground)", margin: "5px 0 9px" }}>
                    Exact-title candidates from verified syllabus records. These are suggestions only, not confirmed mappings. Check the actual lesson content before assigning objectives.
                  </p>
                  {selected.provenance.mapping_suggestions.map((candidate, index) => (
                    <div key={`${candidate.knowledge_key}-${index}`} style={{ padding: "8px 0", borderTop: index ? "1px solid var(--card-border)" : "none" }}>
                      <div style={{ fontSize: 12, fontWeight: 650, color: "var(--foreground)" }}>{candidate.title}</div>
                      <div style={{ fontSize: 11, color: "var(--muted-foreground)", marginTop: 3 }}>{candidate.kind} · {candidate.knowledge_key} · topic {candidate.topic_key ?? "not specified"}</div>
                      {candidate.objective_keys.length > 0 && <div style={{ fontSize: 11, color: "var(--muted-foreground)", marginTop: 3 }}>Objectives: {candidate.objective_keys.join(", ")}</div>}
                    </div>
                  ))}
                </div>
              )}
              <div style={{ marginBottom: 12 }}><label style={labelStyle}>Lesson title</label><input value={title} onChange={(event) => setTitle(event.target.value)} style={fieldStyle} /></div>
              <div style={{ marginBottom: 12 }}><label style={labelStyle}>Topic key</label><input value={topicKey} onChange={(event) => setTopicKey(event.target.value)} style={fieldStyle} /></div>
              <div style={{ marginBottom: 12 }}><label style={labelStyle}>Lesson blocks (JSON)</label><textarea value={contentText} onChange={(event) => setContentText(event.target.value)} rows={14} spellCheck={false} style={{ ...fieldStyle, fontFamily: "monospace", resize: "vertical" }} /></div>
              <div style={{ marginBottom: 12 }}><label style={labelStyle}>Source provenance (JSON). Include a verifiable source_reference.</label><textarea value={provenanceText} onChange={(event) => setProvenanceText(event.target.value)} rows={5} spellCheck={false} style={{ ...fieldStyle, fontFamily: "monospace", resize: "vertical" }} /></div>
              <div style={{ marginBottom: 14 }}><label style={labelStyle}>Quality checks (JSON). All four checks and substantive review_notes are required to publish.</label><textarea value={qualityText} onChange={(event) => setQualityText(event.target.value)} rows={7} spellCheck={false} style={{ ...fieldStyle, fontFamily: "monospace", resize: "vertical" }} /></div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button disabled={saving} onClick={() => void save()} style={{ ...fieldStyle, width: "auto", cursor: "pointer" }}>{saving ? "Saving…" : "Save draft"}</button>
                <button disabled={saving} onClick={() => void save("in_review")} style={{ ...fieldStyle, width: "auto", cursor: "pointer" }}>Move to review</button>
                <button disabled={saving} onClick={() => void save("approved")} style={{ ...fieldStyle, width: "auto", cursor: "pointer", borderColor: "var(--primary)" }}>Approve & publish</button>
              </div>
            </>}
          </section>
        </div>
      </div>
    </div>
  );
}
