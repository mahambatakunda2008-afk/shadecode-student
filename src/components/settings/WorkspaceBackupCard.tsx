"use client";

import { useRef, useState } from "react";
import { Download, FileUp, LockKeyhole, ShieldCheck } from "lucide-react";
import {
  createActiveWorkspaceBackup,
  downloadWorkspaceBackup,
  restoreWorkspaceBackupText,
} from "@/lib/local-first/workspaceBackup";

export function WorkspaceBackupCard() {
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const exportBackup = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const backup = await createActiveWorkspaceBackup(passphrase);
      downloadWorkspaceBackup(backup);
      setStatus(`Encrypted backup created with ${backup.recordCount} workspace records.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Backup could not be created.");
    } finally {
      setBusy(false);
    }
  };

  const importBackup = async (file?: File) => {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error("This backup file is larger than the supported 100 MB limit.");
      const result = await restoreWorkspaceBackupText(await file.text(), passphrase);
      setStatus(`Restored ${result.imported} records into “${result.label}”. Reloading the study space…`);
      window.setTimeout(() => window.location.reload(), 700);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Backup could not be restored.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <section className="ssc-card p-5 sm:p-6" aria-labelledby="workspace-backup-title">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--surface-2)] text-[var(--primary)]">
          <ShieldCheck size={21} aria-hidden="true" />
        </span>
        <div>
          <h2 id="workspace-backup-title" className="text-xl font-semibold">Local workspace backup</h2>
          <p className="text-sm text-[var(--muted-foreground)]">Keep a portable, encrypted copy of workspace-backed learning data.</p>
        </div>
      </div>

      <label className="grid gap-2">
        <span className="ssc-label">Backup passphrase</span>
        <input
          type="password"
          autoComplete="new-password"
          value={passphrase}
          onChange={(event) => setPassphrase(event.target.value)}
          minLength={12}
          placeholder="At least 12 characters"
          className="ssc-input"
          aria-describedby="workspace-backup-help"
        />
      </label>
      <p id="workspace-backup-help" className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">
        The passphrase encrypts the file on this device. Shadecode cannot recover it if you lose it.
        This backup includes records already stored in the local workspace, not every cloud or legacy account record.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => void exportBackup()} disabled={busy || passphrase.length < 12} className="ssc-button">
          <Download size={17} aria-hidden="true" />
          {busy ? "Working…" : "Create encrypted backup"}
        </button>
        <button type="button" onClick={() => fileInput.current?.click()} disabled={busy || passphrase.length < 12} className="ssc-button ssc-button-secondary">
          <FileUp size={17} aria-hidden="true" />
          Restore backup
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".scbackup,application/json"
          className="sr-only"
          aria-label="Choose a Shadecode workspace backup file"
          onChange={(event) => void importBackup(event.target.files?.[0])}
        />
      </div>

      <p className="mt-3 flex items-start gap-2 text-xs text-[var(--muted-foreground)]">
        <LockKeyhole size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
        Restore always creates a separate workspace. It does not overwrite your current learner data.
      </p>
      {status && <p role="status" aria-live="polite" className="mt-3 text-sm text-[var(--accent)]">{status}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}
    </section>
  );
}
