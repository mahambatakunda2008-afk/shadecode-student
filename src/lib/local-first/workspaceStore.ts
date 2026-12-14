"use client";

import { getActiveWorkspaceId } from "./workspaceIdentity";
import { SQLiteWorkspace, type WorkspaceJson, type WorkspaceRecord } from "../storage/sqliteWorkspace";

export interface LocalWorkspaceBackend {
  put<T extends WorkspaceJson>(record: Omit<WorkspaceRecord<T>, "schemaVersion"> & { schemaVersion?: number }): Promise<void>;
  get<T extends WorkspaceJson>(ownerId: string, recordId: string): Promise<WorkspaceRecord<T> | null>;
  list<T extends WorkspaceJson>(ownerId: string, entity?: string): Promise<WorkspaceRecord<T>[]>;
  delete(ownerId: string, recordId: string): Promise<boolean>;
  importRecords?(ownerId: string, records: Array<Omit<WorkspaceRecord, "ownerId">>): Promise<number>;
  health(): Promise<unknown>;
  close(): Promise<void>;
}

export interface LocalWorkspaceRecord<T extends WorkspaceJson = WorkspaceJson> {
  id: string;
  entity: string;
  payload: T;
  updatedAt?: number;
}

export interface LocalWorkspaceStoreOptions {
  resolveWorkspaceId?: () => string | null;
  createBackend?: () => LocalWorkspaceBackend;
}

/**
 * Workspace-scoped local repository.
 *
 * The active workspace ID is the only owner key this API can write under.
 * It is deliberately separate from Supabase account IDs and cannot enqueue
 * remote sync operations. The SQLite backend remains experimental until the
 * app-level migration and recovery gates are complete.
 */
export class LocalWorkspaceStore {
  private backend: LocalWorkspaceBackend | null = null;
  private backendReady: Promise<LocalWorkspaceBackend> | null = null;
  private readonly resolveWorkspaceId: () => string | null;
  private readonly createBackend: () => LocalWorkspaceBackend;

  constructor(options: LocalWorkspaceStoreOptions = {}) {
    this.resolveWorkspaceId = options.resolveWorkspaceId ?? getActiveWorkspaceId;
    this.createBackend = options.createBackend ?? (() => new SQLiteWorkspace());
  }

  private activeOwner(): string {
    const workspaceId = this.resolveWorkspaceId();
    if (!workspaceId || !workspaceId.startsWith("workspace:")) {
      throw new Error("A valid local learner workspace must be selected before accessing learner data.");
    }
    return workspaceId;
  }

  private async database(): Promise<LocalWorkspaceBackend> {
    if (this.backend) return this.backend;
    if (!this.backendReady) {
      this.backendReady = (async () => {
        const candidate = this.createBackend();
        try {
          await candidate.health();
          this.backend = candidate;
          return candidate;
        } catch (error) {
          await candidate.close().catch(() => undefined);
          throw error;
        }
      })();
    }
    try {
      return await this.backendReady;
    } catch (error) {
      this.backendReady = null;
      throw error;
    }
  }

  async put<T extends WorkspaceJson>(record: LocalWorkspaceRecord<T>): Promise<void> {
    const ownerId = this.activeOwner();
    if (!record.id.trim() || !record.entity.trim()) {
      throw new Error("Local learner records require an ID and entity.");
    }
    const database = await this.database();
    await database.put({
      id: record.id,
      ownerId,
      entity: record.entity,
      payload: record.payload,
      updatedAt: record.updatedAt ?? Date.now(),
    });
  }

  async get<T extends WorkspaceJson>(recordId: string): Promise<WorkspaceRecord<T> | null> {
    const ownerId = this.activeOwner();
    if (!recordId.trim()) return null;
    return (await this.database()).get<T>(ownerId, recordId);
  }

  async list<T extends WorkspaceJson>(entity?: string): Promise<WorkspaceRecord<T>[]> {
    const ownerId = this.activeOwner();
    return (await this.database()).list<T>(ownerId, entity);
  }

  async delete(recordId: string): Promise<boolean> {
    const ownerId = this.activeOwner();
    if (!recordId.trim()) return false;
    return (await this.database()).delete(ownerId, recordId);
  }

  async importRecords(records: Array<Omit<WorkspaceRecord, "ownerId">>): Promise<number> {
    const ownerId = this.activeOwner();
    if (!Array.isArray(records)) throw new Error("Workspace restore records are invalid.");
    const database = await this.database();
    if (!database.importRecords) throw new Error("This local workspace backend does not support transactional restore.");
    return database.importRecords(ownerId, records);
  }

  async close(): Promise<void> {
    const current = this.backend;
    const pending = this.backendReady;
    this.backend = null;
    this.backendReady = null;
    const readyBackend = current ?? (pending ? await pending.catch(() => null) : null);
    if (readyBackend) await readyBackend.close();
  }
}

export const localWorkspaceStore = new LocalWorkspaceStore();
