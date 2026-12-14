import { describe, expect, it } from "vitest";
import {
  decryptWorkspaceBackup,
  encryptWorkspaceBackup,
  type WorkspaceBackupDocument,
} from "./crypto";

const document: WorkspaceBackupDocument = {
  format: "shadecode-workspace",
  version: 1,
  exportedAt: 1_765_700_000_000,
  workspaceLabel: "Learner A",
  records: [
    {
      id: "lesson-notes:lesson-1",
      entity: "lesson-note",
      payload: { lessonId: "lesson-1", content: "Saved offline", savedAt: "2026-12-14T08:00:00.000Z" },
      updatedAt: 1_765_700_000_000,
      schemaVersion: 1,
    },
  ],
};

describe("encrypted portable workspace backups", () => {
  it("encrypts and restores a complete workspace document", async () => {
    const encrypted = await encryptWorkspaceBackup(document, "correct horse battery staple");
    expect(encrypted).toMatchObject({
      format: "shadecode-workspace-backup",
      version: 1,
      algorithm: "AES-GCM",
      kdf: "PBKDF2-SHA-256",
      recordCount: 1,
    });
    expect(JSON.stringify(encrypted)).not.toContain("Saved offline");
    await expect(decryptWorkspaceBackup(encrypted, "correct horse battery staple")).resolves.toEqual(document);
  });

  it("rejects a wrong passphrase and tampered ciphertext", async () => {
    const encrypted = await encryptWorkspaceBackup(document, "correct horse battery staple");
    await expect(decryptWorkspaceBackup(encrypted, "incorrect passphrase")).rejects.toThrow(/unable to decrypt/i);
    const tampered = { ...encrypted, ciphertext: `${encrypted.ciphertext.slice(0, -2)}AA` };
    await expect(decryptWorkspaceBackup(tampered, "correct horse battery staple")).rejects.toThrow(/unable to decrypt/i);
  });

  it("rejects duplicate IDs and invalid workspace records before encryption", async () => {
    const duplicate = {
      ...document,
      records: [document.records[0], document.records[0]],
    };
    await expect(encryptWorkspaceBackup(duplicate, "correct horse battery staple")).rejects.toThrow(/invalid/i);
    const invalid = {
      ...document,
      records: [{ ...document.records[0], schemaVersion: 99 }],
    };
    await expect(encryptWorkspaceBackup(invalid, "correct horse battery staple")).rejects.toThrow(/invalid/i);
  });

  it("requires a strong enough backup passphrase", async () => {
    await expect(encryptWorkspaceBackup(document, "short")).rejects.toThrow(/12 characters/i);
  });
});
