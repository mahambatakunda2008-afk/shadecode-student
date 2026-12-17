"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getRevisionQueue, markRevised, RevisionItem } from "@/lib/revisionQueue";

const MAX_PRIORITY_DISPLAY = 5;

function PriorityBar({ priority }: { priority: number }) {
  const capped = Math.min(priority, MAX_PRIORITY_DISPLAY);
  const pct    = (capped / MAX_PRIORITY_DISPLAY) * 100;
  const color  =
    priority >= 4 ? "#f87171" :
    priority >= 2 ? "#f59e0b" :
    "#6366f1";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
      <div style={{ flex: 1, height: "4px", borderRadius: "99px", background: "var(--muted)", overflow: "hidden" }}>
        <div style={{
          height: "100%", borderRadius: "99px",
          width: `${pct}%`, background: color,
          boxShadow: `0 0 4px ${color}80`,
          transition: "width 0.4s ease",
        }} />
      </div>
      <span style={{ fontSize: "10px", fontWeight: 700, color, minWidth: "14px", textAlign: "right" }}>
        {priority}x
      </span>
    </div>
  );
}

function RevisionSkeleton() {
  return (
    <div style={{ background: "var(--card)", border: "1px solid var(--card-border)", borderRadius: "12px", padding: "16px" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <div style={{ height: "11px", width: "100px", borderRadius: "6px", background: "var(--muted)", animation: "rq-pulse 1.5s ease-in-out infinite" }} />
        {[1, 2, 3].map((i) => (
          <div key={i} style={{ height: "48px", borderRadius: "10px", background: "var(--muted)", animation: "rq-pulse 1.5s ease-in-out infinite", animationDelay: `${i * 0.1}s` }} />
        ))}
      </div>
      <style>{`@keyframes rq-pulse { 0%,100%{opacity:1} 50%{opacity:0.35} }`}</style>
    </div>
  );
}

export default function RevisionQueue({ userId }: { userId: string }) {
  const [items,   setItems]   = useState<RevisionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setActionError(null);
    if (!userId) { setItems([]); setLoading(false); return () => { active = false; }; }
    getRevisionQueue(userId, 5)
      .then(data => { if (active) setItems(data); })
      .catch(() => { if (active) setActionError("Could not load your revision queue. Try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId]);

  const handleRevise = async (item: RevisionItem) => {
    if (pendingId) return;
    setPendingId(item.id);
    setActionError(null);
    try {
      const saved = await markRevised(item.id, userId);
      if (!saved) {
        setActionError("Your revision priority could not be saved. Please try again.");
        return;
      }
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, priority: 1 } : i));
      router.push(
        `/learn?topic=${encodeURIComponent(item.topic)}&subject=${encodeURIComponent(item.subject)}`
      );
    } catch {
      setActionError("Your revision priority could not be saved. Please try again.");
    } finally {
      setPendingId(null);
    }
  };

  if (loading) return <RevisionSkeleton />;
  if (items.length === 0) return actionError ? <p role="status" style={{ color: "var(--danger)", fontSize: "12px" }}>{actionError}</p> : null;

  return (
    <div style={{ background: "var(--card)", border: "1px solid var(--card-border)", borderRadius: "12px", padding: "16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
        <p style={{ fontSize: "11px", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-foreground)", margin: 0 }}>
          Revision Queue
        </p>
        <span style={{ fontSize: "10px", fontWeight: 700, padding: "2px 8px", borderRadius: "20px", background: "rgba(239,68,68,0.1)", color: "var(--danger)" }}>
          {items.length} pending
        </span>
      </div>

      {actionError && <p role="status" style={{ color: "var(--danger)", fontSize: "12px", margin: "0 0 10px" }}>{actionError}</p>}
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {items.map(item => (
          <div key={item.id} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 12px", borderRadius: "10px", background: "var(--muted)" }}>
            <span style={{ fontSize: "10px", fontWeight: 700, padding: "2px 7px", borderRadius: "20px", background: "rgba(99,102,241,0.12)", color: "var(--primary)", flexShrink: 0, whiteSpace: "nowrap" }}>
              {item.subject}
            </span>
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "5px" }}>
              <p style={{ fontSize: "13px", fontWeight: 600, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--foreground)" }}>
                {item.topic}
              </p>
              <PriorityBar priority={item.priority} />
            </div>
            <button
              onClick={() => handleRevise(item)}
              disabled={pendingId !== null}
              aria-busy={pendingId === item.id}
              style={{ flexShrink: 0, background: "var(--primary)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", fontSize: "12px", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", boxShadow: "0 0 8px rgba(99,102,241,0.3)" }}
            >
              {pendingId === item.id ? "Saving…" : "Revise →"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
