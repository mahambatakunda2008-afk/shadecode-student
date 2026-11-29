"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { ChevronRight, FileText, Bookmark, BookmarkCheck, CheckCircle2, Search, X, Download } from "lucide-react";
import type { PastPaperWithState, Syllabus, PaperKind } from "@/lib/exam-hub/types";
import { PAPER_KIND_LABELS } from "@/lib/exam-hub/types";
import { createClient } from "@/lib/supabase/client";
import { listOfflinePapers } from "@/lib/offline/paperStorage";

interface Facets {
  levels: string[];
  sessions: string[];
  years: number[];
}

export default function PastPapersPage() {
  const [syllabi, setSyllabi] = useState<Syllabus[]>([]);
  const [loadingSyllabi, setLoadingSyllabi] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [searchResults, setSearchResults] = useState<PastPaperWithState[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSequenceRef = useRef(0);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => () => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
  }, []);

  function runSearch(query: string) {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    const sequence = ++searchSequenceRef.current;
    setSearchError(null);
    if (!query.trim()) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const response = await fetch(`/api/exam-hub/search?q=${encodeURIComponent(query)}`);
        if (!response.ok) throw new Error("Search is temporarily unavailable. Please try again.");
        const data = await response.json();
        if (sequence !== searchSequenceRef.current) return;
        setSearchResults(Array.isArray(data.papers) ? data.papers : []);
      } catch (err) {
        if (sequence !== searchSequenceRef.current) return;
        setSearchError(err instanceof Error ? err.message : "Search is temporarily unavailable. Please try again.");
        setSearchResults([]);
      } finally {
        if (sequence === searchSequenceRef.current) setSearching(false);
      }
    }, 350); // Debounce requests and ignore stale responses.
  }

  function clearSearch() {
    searchSequenceRef.current += 1;
    setSearchInput("");
    setSearchResults(null);
    setSearchError(null);
    setSearching(false);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
  }

  const [board, setBoard] = useState<string | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const [syllabusId, setSyllabusId] = useState<string | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);

  const [facets, setFacets] = useState<Facets | null>(null);
  const [loadingFacets, setLoadingFacets] = useState(false);

  const [papers, setPapers] = useState<PastPaperWithState[]>([]);
  const [loadingPapers, setLoadingPapers] = useState(false);
  const [offlinePapers, setOfflinePapers] = useState<PastPaperWithState[]>([]);
  const [offlinePaperBytes, setOfflinePaperBytes] = useState(0);


  useEffect(() => {
    let cancelled = false;
    let sequence = 0;
    let activeUserId: string | null = null;
    const supabase = createClient();
    const loadOfflinePapers = async (requestedUserId?: string | null) => {
      const requestSequence = ++sequence;
      try {
        const resolvedUserId = requestedUserId === undefined
          ? (await supabase.auth.getSession()).data.session?.user?.id ?? null
          : requestedUserId;
        if (resolvedUserId !== activeUserId) {
          activeUserId = resolvedUserId;
          if (!cancelled && requestSequence === sequence) {
            setOfflinePapers([]);
            setOfflinePaperBytes(0);
          }
        }
        if (!resolvedUserId) return;
        const saved = await listOfflinePapers(resolvedUserId);
        if (cancelled || requestSequence !== sequence) return;
        setOfflinePapers(saved.map((record) => record.paper));
        setOfflinePaperBytes(saved.reduce((total, record) => total + record.bytes, 0));
      } catch {
        // The online catalogue remains usable when local offline storage is unavailable.
      }
    };
    const handleOfflinePaperUpdated = () => { void loadOfflinePapers(); };
    void loadOfflinePapers();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      void loadOfflinePapers(session?.user?.id ?? null);
    });
    window.addEventListener("shadecode:offline-paper-updated", handleOfflinePaperUpdated);
    return () => {
      cancelled = true;
      sequence += 1;
      subscription.unsubscribe();
      window.removeEventListener("shadecode:offline-paper-updated", handleOfflinePaperUpdated);
    };
  }, []);

  useEffect(() => {
    fetch("/api/exam-hub/syllabi?scope=browse")
      .then((res) => res.json())
      .then((data) => setSyllabi(data.syllabi ?? []))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load subjects"))
      .finally(() => setLoadingSyllabi(false));
  }, []);

  const loadFacets = useCallback((sId: string, lvl: string | null, sess: string | null) => {
    setLoadingFacets(true);
    setError(null);
    const params = new URLSearchParams({ syllabus: sId });
    if (lvl) params.set("level", lvl);
    if (sess) params.set("session", sess);

    fetch(`/api/exam-hub/papers?${params}`)
      .then((res) => res.json())
      .then((data) => setFacets(data.facets ?? null))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load filters"))
      .finally(() => setLoadingFacets(false));
  }, []);

  const loadPapers = useCallback(
    (sId: string, lvl: string, sess: string, yr: number) => {
      setLoadingPapers(true);
      setError(null);
      const params = new URLSearchParams({
        syllabus: sId,
        level: lvl,
        session: sess,
        year: String(yr),
      });

      fetch(`/api/exam-hub/papers?${params}`)
        .then((res) => res.json())
        .then((data) => setPapers(data.papers ?? []))
        .catch((err) => setError(err instanceof Error ? err.message : "Failed to load papers"))
        .finally(() => setLoadingPapers(false));
    },
    []
  );

  function selectBoard(b: string) {
    setBoard(b);
    setLevel(null);
    setSyllabusId(null);
    setSession(null);
    setYear(null);
    setPapers([]);
  }

  function selectLevel(lvl: string) {
    setLevel(lvl);
    setSyllabusId(null);
    setSession(null);
    setYear(null);
    setPapers([]);
  }

  function selectSyllabus(id: string) {
    if (!level) return;
    setSyllabusId(id);
    setSession(null);
    setYear(null);
    setPapers([]);
    loadFacets(id, level, null);
  }

  function selectSession(sess: string) {
    if (!syllabusId || !level) return;
    setSession(sess);
    setYear(null);
    setPapers([]);
    loadFacets(syllabusId, level, sess);
  }

  function selectYear(yr: number) {
    if (!syllabusId || !level || !session) return;
    setYear(yr);
    loadPapers(syllabusId, level, session, yr);
  }

  function resetTo(crumbIndex: number) {
    // crumbs: [0]="Past Papers" -> board step, [1]=board -> level step,
    // [2]=level -> subject step, [3]=subject -> session step, [4]=session -> year step
    if (crumbIndex <= 0) {
      setBoard(null);
      setLevel(null);
      setSyllabusId(null);
      setSession(null);
      setYear(null);
      setPapers([]);
    } else if (crumbIndex === 1) {
      setLevel(null);
      setSyllabusId(null);
      setSession(null);
      setYear(null);
      setPapers([]);
    } else if (crumbIndex === 2) {
      setSyllabusId(null);
      setSession(null);
      setYear(null);
      setPapers([]);
    } else if (crumbIndex === 3) {
      setSession(null);
      setYear(null);
      setPapers([]);
      if (syllabusId && level) loadFacets(syllabusId, level, null);
    } else if (crumbIndex === 4) {
      setYear(null);
      setPapers([]);
    }
  }

  const boards = [...new Set(syllabi.map((s) => s.board))].sort();
  const levelsForBoard = board
    ? [...new Set(syllabi.filter((s) => s.board === board).flatMap((s) => s.levels))].sort()
    : [];
  const subjectsForLevel =
    board && level ? syllabi.filter((s) => s.board === board && s.levels.includes(level)) : [];
  const selectedSyllabus = syllabi.find((s) => s.id === syllabusId) ?? null;

  return (
    <div className="ssc-page min-h-screen px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="ssc-page-header mb-6"><p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">Exam Hub</p><h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)] sm:text-3xl">Past papers</h1><p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)]">Find a paper by exam board, level, subject, session and year, or search the library directly.</p></header>
        {offlinePapers.length > 0 && (
          <section aria-label="Papers saved on this device" className="mb-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]"><Download size={15} /> Saved on this device</div>
              <span className="text-xs text-[var(--muted-foreground)]">{offlinePapers.length} paper{offlinePapers.length === 1 ? "" : "s"} · {(offlinePaperBytes / (1024 * 1024)).toFixed(1)} MB</span>
            </div>
            <PapersList papers={offlinePapers} />
          </section>
        )}
        <div className="relative mb-5">
          <Search size={16} color="var(--muted-foreground)" style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)" }} />
          <label htmlFor="past-paper-search" className="sr-only">Search past papers</label>
          <input
            id="past-paper-search"
            type="search"
            autoComplete="off"
            aria-label="Search past papers by subject, session, year, or paper number"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              runSearch(e.target.value);
            }}
            placeholder='Try "Physics May June 2024 Paper 42"'
            className="ssc-focus-ring min-h-12 w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-11 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors hover:border-[var(--border-strong)]"
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Clear past-paper search"
              title="Clear search"
              onClick={clearSearch}
              style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", display: "flex" }}
            >
              <X size={16} color="var(--muted-foreground)" />
            </button>
          )}
        </div>

        {searchResults !== null ? (
          <section aria-label="Past-paper search results" aria-busy={searching}>
            {searchError && <p role="alert" className="mb-3 rounded-xl border border-[var(--danger)]/20 bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger)]">{searchError}</p>}
            <Step title={searching ? "Searching…" : `${searchResults.length} result${searchResults.length === 1 ? "" : "s"}`} loading={searching}>
            {searchError ? null : searchResults.length === 0 && !searching ? (
              <EmptyState message="No matching papers. Try fewer or different words." />
            ) : (
              <PapersList papers={searchResults} />
            )}
            </Step>
          </section>
        ) : (
          <>
            <div className="mb-5 flex items-center gap-2 text-xs font-semibold text-[var(--text-tertiary)]"><FileText size={14} /> Exam library</div>
            <Breadcrumb
              board={board}
              level={level}
              subject={selectedSyllabus?.subject ?? null}
              session={session}
              year={year}
              onReset={resetTo}
            />

        {error && (
          <div
            style={{
              padding: 16,
              borderRadius: 14,
              background: "var(--danger-soft)",
              border: "1px solid color-mix(in srgb, var(--danger) 24%, transparent)",
              marginBottom: 20,
            }}
          >
            <p style={{ color: "var(--danger)", margin: 0, fontSize: 13 }}>{error}</p>
          </div>
        )}

        {/* Step 0: Exam board */}
        {!board && (
          <Step title="Choose an exam board" loading={loadingSyllabi}>
            {boards.length === 0 && !loadingSyllabi ? (
              <EmptyState message="No exam boards available yet. Check back soon." />
            ) : (
              <Grid>
                {boards.map((b) => (
                  <OptionCard key={b} label={b} onClick={() => selectBoard(b)} />
                ))}
              </Grid>
            )}
          </Step>
        )}

        {/* Step 1: Level */}
        {board && !level && (
          <Step title="Choose a level" loading={loadingSyllabi}>
            {levelsForBoard.length === 0 && !loadingSyllabi ? (
              <EmptyState message="No levels available yet for this board. Check back soon." />
            ) : (
              <Grid>
                {levelsForBoard.map((lvl) => (
                  <OptionCard key={lvl} label={lvl} onClick={() => selectLevel(lvl)} />
                ))}
              </Grid>
            )}
          </Step>
        )}

        {/* Step 2: Subject */}
        {board && level && !syllabusId && (
          <Step title="Choose a subject" loading={loadingSyllabi}>
            {subjectsForLevel.length === 0 && !loadingSyllabi ? (
              <EmptyState message="No subjects available yet for this level. Check back soon." />
            ) : (
              <Grid>
                {subjectsForLevel.map((s) => (
                  <OptionCard key={s.id} label={s.subject} onClick={() => selectSyllabus(s.id)} />
                ))}
              </Grid>
            )}
          </Step>
        )}

        {/* Step 3: Session */}
        {syllabusId && !session && (
          <Step title="Choose a session" loading={loadingFacets}>
            {facets && facets.sessions.length === 0 && !loadingFacets ? (
              <EmptyState message="No papers uploaded for this subject yet." />
            ) : (
              <Grid>
                {facets?.sessions.map((sess) => (
                  <OptionCard key={sess} label={sess} onClick={() => selectSession(sess)} />
                ))}
              </Grid>
            )}
          </Step>
        )}

        {/* Step 4: Year */}
        {syllabusId && session && !year && (
          <Step title="Choose a year" loading={loadingFacets}>
            <Grid>
              {facets?.years.map((yr) => (
                <OptionCard key={yr} label={String(yr)} onClick={() => selectYear(yr)} />
              ))}
            </Grid>
          </Step>
        )}

        {/* Step 5: Papers */}
        {syllabusId && session && year && (
          <Step title={`${session} ${year} papers`} loading={loadingPapers}>
            {papers.length === 0 && !loadingPapers ? (
              <EmptyState message="No papers uploaded for this session yet." />
            ) : (
              <PapersList papers={papers} />
            )}
          </Step>
        )}
          </>
        )}
      </div>
    </div>
  );
}

/* ── Sub-components ───────────────────────────────────────────────────── */

function Breadcrumb({
  board,
  level,
  subject,
  session,
  year,
  onReset,
}: {
  board: string | null;
  level: string | null;
  subject: string | null;
  session: string | null;
  year: number | null;
  onReset: (toIndex: number) => void;
}) {
  const crumbs = ["Past Papers", board, level, subject, session, year ? String(year) : null].filter(
    Boolean
  ) as string[];

  return (
    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 24 }}>
      {crumbs.map((crumb, i) => {
        const isLast = i === crumbs.length - 1;
        return (
          <span key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              onClick={() => !isLast && onReset(i)}
              disabled={isLast}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                cursor: isLast ? "default" : "pointer",
                fontSize: isLast ? 22 : 14,
                fontWeight: isLast ? 700 : 500,
                color: isLast ? "var(--foreground)" : "var(--muted-foreground)",
              }}
            >
              {crumb}
            </button>
            {!isLast && <ChevronRight size={14} color="var(--muted-foreground)" />}
          </span>
        );
      })}
    </div>
  );
}

function Step({
  title,
  loading,
  children,
}: {
  title: string;
  loading: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h2 style={{ fontSize: 15, fontWeight: 600, color: "var(--foreground)", marginBottom: 14 }}>
        {title}
      </h2>
      {loading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12 }}>
          {[...Array(4)].map((_, i) => (
            <div key={i} style={{ height: 64, borderRadius: 14, background: "var(--surface-2)" }} />
          ))}
        </div>
      ) : (
        children
      )}
    </div>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12 }}>
      {children}
    </div>
  );
}

function OptionCard({ label, sub, onClick }: { label: string; sub?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="ssc-focus-ring min-h-16 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--interactive-hover)]"
      style={{
        padding: "16px 18px",
        borderRadius: 14,
        background: "var(--surface-2)",
        border: "1px solid var(--card-border)",
        textAlign: "left",
        cursor: "pointer",
        color: "var(--foreground)",
        fontSize: 14,
        fontWeight: 600,
      }}
    >
      {label}
      {sub && (
        <div style={{ fontSize: 12, fontWeight: 400, color: "var(--muted-foreground)", marginTop: 2 }}>
          {sub}
        </div>
      )}
    </button>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div
      style={{
        padding: 40,
        borderRadius: 18,
        background: "var(--surface-2)",
        border: "1px solid var(--card-border)",
        textAlign: "center",
      }}
    >
      <FileText size={32} color="var(--muted-foreground)" style={{ margin: "0 auto 12px" }} />
      <p style={{ fontSize: 14, color: "var(--muted-foreground)", margin: 0 }}>{message}</p>
    </div>
  );
}

function PapersList({ papers }: { papers: PastPaperWithState[] }) {
  // Group by paper_number + variant so qp/ms/in/gt for the same paper sit together
  const grouped = new Map<string, PastPaperWithState[]>();
  for (const p of papers) {
    const key = `${p.paper_number}-${p.variant}`;
    grouped.set(key, [...(grouped.get(key) ?? []), p]);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {[...grouped.entries()].map(([key, group]) => {
        const [paperNumber, variant] = key.split("-");
        const qp = group.find((g) => g.kind === "qp");
        return (
          <div
            key={key}
            style={{
              padding: 16,
              borderRadius: 14,
              background: "var(--surface-2)",
              border: "1px solid var(--card-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--foreground)" }}>
                Paper {paperNumber} / {variant}
              </div>
              <div style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 2 }}>
                {qp?.state?.status === "completed" && "Completed"}
                {qp?.state?.status === "in_progress" && "In progress"}
                {(!qp?.state || qp.state.status === "not_started") && "Not started"}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {group.map((doc) => (
                <Link
                  key={doc.id}
                  href={`/exam-hub/papers/${doc.id}`}
                  className="ssc-focus-ring transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--interactive-hover)]"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "8px 12px",
                    borderRadius: 10,
                    background: "var(--surface)",
                    border: "1px solid var(--card-border)",
                    color: "var(--foreground)",
                    fontSize: 12,
                    fontWeight: 500,
                    textDecoration: "none",
                  }}
                >
                  {doc.state?.status === "completed" ? (
                    <CheckCircle2 size={14} color="var(--accent)" />
                  ) : doc.state?.bookmarked ? (
                    <BookmarkCheck size={14} color="var(--warning)" />
                  ) : (
                    <Bookmark size={14} color="var(--muted-foreground)" />
                  )}
                  {PAPER_KIND_LABELS[doc.kind as PaperKind]}
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
