import type { EncryptedSyncBundle, SyncBundle } from "./types";

const PBKDF2_ITERATIONS = 250_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer as ArrayBuffer;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: toArrayBuffer(salt), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptBundle(bundle: SyncBundle, passphrase: string): Promise<EncryptedSyncBundle> {
  if (typeof crypto === "undefined" || !crypto.subtle) throw new Error("Web Crypto is unavailable in this environment");
  if (passphrase.length < 8) throw new Error("Sync passphrase must be at least 8 characters");
  if (bundle.version !== 2) throw new Error("Only canonical sync bundles can be encrypted");

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(bundle));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintext),
  );

  return {
    version: 1,
    algorithm: "AES-GCM",
    kdf: "PBKDF2-SHA-256",
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    createdAt: Date.now(),
  };
}

export async function decryptBundle(encrypted: EncryptedSyncBundle, passphrase: string): Promise<SyncBundle> {
  if (encrypted.version !== 1 || encrypted.algorithm !== "AES-GCM" || encrypted.kdf !== "PBKDF2-SHA-256") {
    throw new Error("Unsupported Shadecode encrypted bundle");
  }

  const salt = base64ToBytes(encrypted.salt);
  const iv = base64ToBytes(encrypted.iv);
  const ciphertext = base64ToBytes(encrypted.ciphertext);
  const key = await deriveKey(passphrase, salt);

  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    );
    const bundle = JSON.parse(new TextDecoder().decode(plaintext)) as SyncBundle;
    if (bundle.version !== 2 || !bundle.userId || !Array.isArray(bundle.records) || !Array.isArray(bundle.operations)) {
      throw new Error("Invalid sync bundle");
    }
    return bundle;
  } catch {
    throw new Error("Unable to decrypt sync bundle. Check the passphrase.");
  }
}

export function downloadEncryptedBundle(bundle: EncryptedSyncBundle): void {
  const blob = new Blob([JSON.stringify(bundle)], { type: "application/vnd.shadecode.sync+json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `shadecode-backup-${new Date().toISOString().slice(0, 10)}.scsync`;
  anchor.click();
  URL.revokeObjectURL(url);
}


export interface EncryptedWorkspaceBackup {
  format: "shadecode-workspace-backup";
  version: 1;
  algorithm: "AES-GCM";
  kdf: "PBKDF2-SHA-256";
  iterations: 250_000;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: number;
  recordCount: number;
}

export interface WorkspaceBackupDocument {
  format: "shadecode-workspace";
  version: 1;
  exportedAt: number;
  workspaceLabel: string;
  records: Array<{
    id: string;
    entity: string;
    payload: import("../storage/sqliteWorkspace").WorkspaceJson;
    updatedAt: number;
    schemaVersion: number;
  }>;
}

function isWorkspaceBackupDocument(value: unknown): value is WorkspaceBackupDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.format !== "shadecode-workspace" || candidate.version !== 1 ||
      (typeof candidate.exportedAt !== "number" || !Number.isFinite(candidate.exportedAt)) || typeof candidate.workspaceLabel !== "string" ||
      !Array.isArray(candidate.records) || candidate.records.length > 50000) return false;
  const ids = new Set<string>();
  for (const item of candidate.records) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const record = item as Record<string, unknown>;
    if (typeof record.id !== "string" || !record.id.trim() || record.id.length > 512 ||
        typeof record.entity !== "string" || !record.entity.trim() || record.entity.length > 128 ||
        typeof record.updatedAt !== "number" || !Number.isFinite(record.updatedAt) || record.updatedAt < 0 ||
        record.schemaVersion !== 1 || !("payload" in record) || ids.has(record.id)) return false;
    ids.add(record.id);
  }
  return true;
}

export async function encryptWorkspaceBackup(
  document: WorkspaceBackupDocument,
  passphrase: string,
): Promise<EncryptedWorkspaceBackup> {
  if (typeof crypto === "undefined" || !crypto.subtle) throw new Error("Web Crypto is unavailable in this environment.");
  if (passphrase.length < 12) throw new Error("Choose a backup passphrase with at least 12 characters.");
  if (!isWorkspaceBackupDocument(document)) throw new Error("Workspace backup data is invalid.");
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(document));
  if (plaintext.byteLength > 100 * 1024 * 1024) {
    throw new Error("This workspace is larger than the supported 100 MB backup limit.");
  }
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintext),
  );
  return {
    format: "shadecode-workspace-backup",
    version: 1,
    algorithm: "AES-GCM",
    kdf: "PBKDF2-SHA-256",
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    createdAt: Date.now(),
    recordCount: document.records.length,
  };
}

export async function decryptWorkspaceBackup(
  encrypted: EncryptedWorkspaceBackup,
  passphrase: string,
): Promise<WorkspaceBackupDocument> {
  if (typeof crypto === "undefined" || !crypto.subtle) throw new Error("Web Crypto is unavailable in this environment.");
  if (!encrypted || encrypted.format !== "shadecode-workspace-backup" || encrypted.version !== 1 ||
      encrypted.algorithm !== "AES-GCM" || encrypted.kdf !== "PBKDF2-SHA-256" ||
      encrypted.iterations !== PBKDF2_ITERATIONS || !Number.isFinite(encrypted.createdAt) ||
      !Number.isInteger(encrypted.recordCount) || encrypted.recordCount < 0 || encrypted.recordCount > 50000) {
    throw new Error("Unsupported or invalid Shadecode workspace backup.");
  }
  let plaintext: ArrayBuffer;
  try {
    const salt = base64ToBytes(encrypted.salt);
    const iv = base64ToBytes(encrypted.iv);
    const ciphertext = base64ToBytes(encrypted.ciphertext);
    if (salt.byteLength !== SALT_BYTES || iv.byteLength !== IV_BYTES || !ciphertext.byteLength) {
      throw new Error("Invalid encrypted backup data.");
    }
    const key = await deriveKey(passphrase, salt);
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    );
  } catch {
    throw new Error("Unable to decrypt workspace backup. Check the passphrase and file.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new Error("The decrypted workspace backup is not valid JSON.");
  }
  if (!isWorkspaceBackupDocument(parsed) || parsed.records.length !== encrypted.recordCount) {
    throw new Error("The decrypted workspace backup failed its integrity checks.");
  }
  return parsed;
}
