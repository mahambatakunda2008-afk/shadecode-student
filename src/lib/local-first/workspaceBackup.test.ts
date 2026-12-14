import { describe, expect, it, vi } from "vitest";
import { parseEncryptedWorkspaceBackup } from "./workspaceBackup";

const envelope = {
  format: "shadecode-workspace-backup",
  version: 1,
  algorithm: "AES-GCM",
  kdf: "PBKDF2-SHA-256",
  iterations: 250_000,
  salt: "AAAAAAAAAAAAAAAAAAAAAA==",
  iv: "AAAAAAAAAAAAAAAA",
  ciphertext: "AQID",
  createdAt: 1_765_700_000_000,
  recordCount: 2,
};

describe("portable workspace backup file parser", () => {
  it("accepts the supported encrypted backup envelope", () => {
    expect(parseEncryptedWorkspaceBackup(JSON.stringify(envelope))).toMatchObject({
      format: "shadecode-workspace-backup",
      version: 1,
      recordCount: 2,
    });
  });

  it("rejects malformed JSON and unsupported backup versions", () => {
    expect(() => parseEncryptedWorkspaceBackup("not json")).toThrow(/valid Shadecode backup/i);
    expect(() => parseEncryptedWorkspaceBackup(JSON.stringify({ ...envelope, version: 9 })))
      .toThrow(/not a supported Shadecode workspace backup/i);
  });

  it("rejects oversized files and unreasonable record counts", () => {
    const FakeTextEncoder = class {
      encode() { return { byteLength: 100 * 1024 * 1024 + 1 } as Uint8Array; }
    };
    vi.stubGlobal("TextEncoder", FakeTextEncoder as unknown as typeof TextEncoder);
    try {
      expect(() => parseEncryptedWorkspaceBackup("oversized")).toThrow(/100 MB limit/i);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(() => parseEncryptedWorkspaceBackup(JSON.stringify({ ...envelope, recordCount: 50001 })))
      .toThrow(/not a supported Shadecode workspace backup/i);
  });
});
