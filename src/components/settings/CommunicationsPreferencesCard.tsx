"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2 } from "lucide-react";

type Purpose = "study_session_reminder" | "exam_approaching" | "important_learning_alert";
type Preferences = Record<Purpose, boolean>;

const OPTIONS: Array<{ id: Purpose; title: string; description: string }> = [
  { id: "study_session_reminder", title: "Study-session reminders", description: "A short nudge before a planned study session." },
  { id: "exam_approaching", title: "Exam reminders", description: "Important reminders when an exam is approaching." },
  { id: "important_learning_alert", title: "Important learning alerts", description: "High-value learning updates that should not wait for an app visit." },
];

const EMPTY: Preferences = {
  study_session_reminder: false,
  exam_approaching: false,
  important_learning_alert: false,
};

export function CommunicationsPreferencesCard() {
  const [preferences, setPreferences] = useState<Preferences>(EMPTY);
  const [linked, setLinked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Purpose | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/account/communication-consents", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || "Unable to load preferences.");
      const whatsappStatus = await fetch("/api/account/whatsapp/status", { cache: "no-store" });
      const whatsapp = whatsappStatus.ok ? await whatsappStatus.json() : null;
      setLinked(whatsapp?.connected === true);
      const next = { ...EMPTY };
      for (const consent of payload.consents ?? []) {
        if (consent.channel === "whatsapp" && consent.granted === true && consent.purpose in next) {
          next[consent.purpose as Purpose] = true;
        }
      }
      setPreferences(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load preferences.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const update = async (purpose: Purpose, enabled: boolean) => {
    setSaving(purpose);
    setError(null);
    try {
      const response = await fetch("/api/account/communication-consents", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "whatsapp", purpose, granted: enabled }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || "Unable to save preference.");
      setPreferences((current) => ({ ...current, [purpose]: payload.granted === true }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save preference.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="ssc-card p-5" aria-labelledby="communications-preferences-title">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-glow)] text-[var(--primary)]">
          <BellRing size={21} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 id="communications-preferences-title" className="text-xl font-semibold">WhatsApp notifications</h2>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">Choose which useful Student updates Shadecode may send to your linked WhatsApp account. You can switch these off at any time.</p>
        </div>
      </div>

      {!linked && (
        <p className="mt-4 rounded-xl border border-[var(--card-border)] bg-[var(--surface-2)] p-3 text-sm text-[var(--muted-foreground)]">
          Link WhatsApp above before enabling outbound notifications.
        </p>
      )}

      <div className="mt-4 divide-y divide-[var(--card-border)]">
        {OPTIONS.map((option) => (
          <label key={option.id} className="flex items-start justify-between gap-4 py-4">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-[var(--foreground)]">{option.title}</span>
              <span className="mt-1 block text-xs leading-5 text-[var(--muted-foreground)]">{option.description}</span>
            </span>
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-[var(--primary)]"
              checked={preferences[option.id]}
              disabled={loading || saving !== null || (!linked && !preferences[option.id])}
              onChange={(event) => void update(option.id, event.target.checked)}
              aria-label={option.title}
            />
          </label>
        ))}
      </div>

      {loading && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Loading preferences…</p>}
      {saving && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Saving preference…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}
      {!loading && !error && (
        <p className="mt-2 flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <CheckCircle2 size={14} aria-hidden="true" /> Your choices are saved to your account.
        </p>
      )}
    </section>
  );
}
