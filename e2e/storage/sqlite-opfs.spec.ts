import { expect, test } from "@playwright/test";

type StorageApi = {
  open(): Promise<{ engine: string; vfs: string; persistent: boolean }>;
  put(record: { id: string; ownerId: string; entity: string; payload: { title: string; score: number } }): Promise<void>;
  get(ownerId: string, id: string): Promise<{ id: string; ownerId: string; payload: { title: string; score: number } } | null>;
  delete(ownerId: string, id: string): Promise<boolean>;
  importRecords(ownerId: string, records: Array<{ id: string; entity: string; payload: { title: string; score: number }; updatedAt: number; schemaVersion: number }>): Promise<number>;
  list(ownerId: string, entity?: string): Promise<Array<{ id: string; ownerId: string; entity: string; payload: { title: string; score: number } }>>;
  close(): Promise<void>;
};

test("persists records across worker close and page reload", async ({ page }) => {
  await page.goto("/");
  const recordId = `persistence-${Date.now()}`;
  const ownerId = "playwright-local-owner";

  const health = await page.evaluate(async () => window.__storageTest!.open());
  expect(health).toMatchObject({ engine: "sqlite-wasm", vfs: "opfs-sahpool", persistent: true });

  await page.evaluate(async ({ recordId, ownerId }) => {
    await window.__storageTest!.put({
      id: recordId,
      ownerId,
      entity: "playwright-check",
      payload: { title: "OPFS persistence check", score: 42 },
    });
    await window.__storageTest!.close();
  }, { recordId, ownerId });

  await page.reload();
  await page.evaluate(async () => window.__storageTest!.open());
  const restored = await page.evaluate(async ({ recordId, ownerId }) => {
    const value = await window.__storageTest!.get(ownerId, recordId);
    await window.__storageTest!.delete(ownerId, recordId);
    await window.__storageTest!.close();
    return value;
  }, { recordId, ownerId });

  expect(restored).toMatchObject({
    id: recordId,
    ownerId,
    payload: { title: "OPFS persistence check", score: 42 },
  });
});

test("isolates identical record IDs across different workspace owners", async ({ page }) => {
  await page.goto("/");
  const recordId = `owner-scope-${Date.now()}`;
  await page.evaluate(async () => window.__storageTest!.open());

  await page.evaluate(async ({ recordId }) => {
    await window.__storageTest!.put({
      id: recordId,
      ownerId: "owner-a",
      entity: "scope-check",
      payload: { title: "private to A", score: 1 },
    });
    await window.__storageTest!.put({
      id: recordId,
      ownerId: "owner-b",
      entity: "scope-check",
      payload: { title: "private to B", score: 2 },
    });
  }, { recordId });

  const ownerA = await page.evaluate(async ({ recordId }) =>
    window.__storageTest!.get("owner-a", recordId), { recordId });
  const ownerB = await page.evaluate(async ({ recordId }) =>
    window.__storageTest!.get("owner-b", recordId), { recordId });
  expect(ownerA).toMatchObject({ ownerId: "owner-a", payload: { title: "private to A", score: 1 } });
  expect(ownerB).toMatchObject({ ownerId: "owner-b", payload: { title: "private to B", score: 2 } });

  await page.evaluate(async ({ recordId }) => {
    await window.__storageTest!.delete("owner-a", recordId);
  }, { recordId });
  const ownerBAfterDelete = await page.evaluate(async ({ recordId }) =>
    window.__storageTest!.get("owner-b", recordId), { recordId });
  expect(ownerBAfterDelete).toMatchObject({ ownerId: "owner-b", payload: { title: "private to B", score: 2 } });
  await page.evaluate(async () => window.__storageTest!.close());
});

test("enforces one active database worker and releases the lock on close", async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([first.goto("/"), second.goto("/")]);

  await first.evaluate(async () => window.__storageTest!.open());
  await expect(second.evaluate(async () => window.__storageTest!.open()))
    .rejects.toThrow(/already open in another tab/i);

  await first.evaluate(async () => window.__storageTest!.close());
  const reopened = await second.evaluate(async () => window.__storageTest!.open());
  expect(reopened).toMatchObject({ engine: "sqlite-wasm", persistent: true });

  await second.evaluate(async () => window.__storageTest!.close());
  await context.close();
});


test("restores a workspace atomically and refuses to overwrite a non-empty owner", async ({ page }) => {
  await page.goto("/");
  const ownerId = `restore-owner-${Date.now()}`;
  await page.evaluate(async () => window.__storageTest!.open());

  const imported = await page.evaluate(async ({ ownerId }) => {
    return window.__storageTest!.importRecords(ownerId, [
      {
        id: "lesson-note:one",
        entity: "lesson-note",
        payload: { title: "Recovered note", score: 1 },
        updatedAt: 100,
        schemaVersion: 1,
      },
      {
        id: "lesson-progress:one",
        entity: "lesson-progress",
        payload: { title: "Recovered progress", score: 80 },
        updatedAt: 200,
        schemaVersion: 1,
      },
    ]);
  }, { ownerId });
  expect(imported).toBe(2);

  const records = await page.evaluate(async ({ ownerId }) => window.__storageTest!.list(ownerId), { ownerId }) as unknown as unknown as Array<{ id: string; ownerId: string; entity: string; payload: { title: string; score: number } }>;
  expect(records).toHaveLength(2);
  expect(records.map((record) => record.id).sort()).toEqual(["lesson-note:one", "lesson-progress:one"]);

  await expect(page.evaluate(async ({ ownerId }) => window.__storageTest!.importRecords(ownerId, [
    {
      id: "replacement",
      entity: "lesson-note",
      payload: { title: "Must not overwrite", score: 999 },
      updatedAt: 300,
      schemaVersion: 1,
    },
  ]), { ownerId })).rejects.toThrow(/new, empty workspace/i);

  const unchanged = await page.evaluate(async ({ ownerId }) => window.__storageTest!.list(ownerId), { ownerId }) as Array<{ id: string; ownerId: string; entity: string; payload: { title: string; score: number } }>;
  expect(unchanged).toHaveLength(2);
  expect(unchanged.some((record) => JSON.stringify(record.payload).includes("Must not overwrite"))).toBe(false);
  await page.evaluate(async () => window.__storageTest!.close());
});

test("rolls back every imported record when a batch insert fails", async ({ page }) => {
  await page.goto("/");
  const ownerId = `rollback-owner-${Date.now()}`;
  await page.evaluate(async () => window.__storageTest!.open());

  await expect(page.evaluate(async ({ ownerId }) => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    return window.__storageTest!.importRecords(ownerId, [
      {
        id: "first-record",
        entity: "lesson-note",
        payload: { title: "First", score: 1 },
        updatedAt: 100,
        schemaVersion: 1,
      },
      {
        id: "circular-record",
        entity: "lesson-note",
        payload: circular as unknown as { title: string; score: number },
        updatedAt: 200,
        schemaVersion: 1,
      },
    ]);
  }, { ownerId })).rejects.toThrow();

  const records = await page.evaluate(async ({ ownerId }) => window.__storageTest!.list(ownerId), { ownerId });
  expect(records).toHaveLength(0);
  await page.evaluate(async () => window.__storageTest!.close());
});
