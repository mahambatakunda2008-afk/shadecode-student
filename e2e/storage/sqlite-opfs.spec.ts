import { expect, test } from "@playwright/test";

type StorageApi = {
  open(): Promise<{ engine: string; vfs: string; persistent: boolean }>;
  put(record: { id: string; ownerId: string; entity: string; payload: { title: string; score: number } }): Promise<void>;
  get(ownerId: string, id: string): Promise<{ id: string; ownerId: string; payload: { title: string; score: number } } | null>;
  delete(ownerId: string, id: string): Promise<boolean>;
  close(): Promise<void>;
};

async function call<T>(page: import("@playwright/test").Page, action: (api: StorageApi) => Promise<T>): Promise<T> {
  return page.evaluate(async (source) => {
    const api = window.__storageTest as StorageApi;
    return (0, eval)(`(${source})`)(api);
  }, action.toString());
}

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

test("prevents cross-owner reads and writes", async ({ page }) => {
  await page.goto("/");
  const recordId = `owner-scope-${Date.now()}`;
  await page.evaluate(async () => window.__storageTest!.open());
  await page.evaluate(async ({ recordId }) => {
    await window.__storageTest!.put({
      id: recordId,
      ownerId: "owner-a",
      entity: "scope-check",
      payload: { title: "private", score: 1 },
    });
  }, { recordId });

  const crossOwnerRead = await page.evaluate(async ({ recordId }) =>
    window.__storageTest!.get("owner-b", recordId), { recordId });
  expect(crossOwnerRead).toBeNull();

  await expect(page.evaluate(async ({ recordId }) => {
    await window.__storageTest!.put({
      id: recordId,
      ownerId: "owner-b",
      entity: "scope-check",
      payload: { title: "overwrite attempt", score: 999 },
    });
  }, { recordId })).rejects.toThrow(/another local workspace/i);

  await page.evaluate(async ({ recordId }) => {
    await window.__storageTest!.delete("owner-a", recordId);
    await window.__storageTest!.close();
  }, { recordId });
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
