import type { OfflineCurriculumKnowledge } from "./storage";

export type CurriculumProvisionResult = {
  total: number;
  downloaded: number;
  alreadyPresent: number;
  failed: number;
};

type ApiKnowledge = {
  id: string; board_id: string; qualification_id: string; level: string;
  syllabus_id: string; syllabus_version: string; subject_id: string;
  kind: string; title: string; content: string; topic_key?: string | null;
  objective_keys?: string[]; metadata?: Record<string, unknown>;
  provenance?: Record<string, unknown>;
};

export async function provisionVerifiedCurriculum(options: {
  userId: string;
  accessToken: string;
  fetcher?: typeof fetch;
  save: (items: OfflineCurriculumKnowledge[], userId: string) => Promise<void>;
  getExistingIds: (userId: string) => Promise<Set<string>>;
}): Promise<CurriculumProvisionResult> {
  if (!options.userId || !options.accessToken) throw new Error("A signed-in learner is required for curriculum provisioning.");
  const fetcher = options.fetcher ?? fetch;
  const items: ApiKnowledge[] = [];
  let offset = 0;
  let total = 0;
  let pageCount = 0;
  while (true) {
    const response = await fetcher(`/api/curriculum/offline?offset=${offset}&limit=100`, {
      method: "GET",
      headers: { Authorization: `Bearer ${options.accessToken}`, Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Could not load verified curriculum (${response.status}).`);
    const payload = await response.json() as { knowledge?: unknown; page?: { offset?: number; limit?: number; total?: number; hasMore?: boolean } };
    if (!Array.isArray(payload.knowledge) || !payload.page ||
        payload.page.offset !== offset || payload.page.limit !== 100 ||
        !Number.isSafeInteger(payload.page.total) || typeof payload.page.hasMore !== "boolean") {
      throw new Error("The verified curriculum catalogue response was incomplete.");
    }
    items.push(...payload.knowledge as ApiKnowledge[]);
    total = payload.page.total as number;
    pageCount += 1;
    if (!payload.page.hasMore) break;
    if (pageCount > 10000) throw new Error("The curriculum catalogue could not be completely paginated.");
    offset += 100;
  }
  if (items.length !== total) throw new Error("Not all verified curriculum pages were received.");

  const existing = await options.getExistingIds(options.userId);
  const result: CurriculumProvisionResult = { total, downloaded: 0, alreadyPresent: 0, failed: 0 };
  const toSave: OfflineCurriculumKnowledge[] = [];
  for (const item of items) {
    if (!item || typeof item.id !== "string" || typeof item.content !== "string" || !item.content.trim()) {
      result.failed += 1;
      continue;
    }
    if (existing.has(item.id)) {
      result.alreadyPresent += 1;
      continue;
    }
    toSave.push({
      id: item.id,
      userId: options.userId,
      boardId: item.board_id,
      qualificationId: item.qualification_id,
      level: item.level,
      syllabusId: item.syllabus_id,
      syllabusVersion: item.syllabus_version,
      subjectId: item.subject_id,
      kind: item.kind,
      title: item.title,
      content: item.content,
      topicKey: item.topic_key,
      objectiveKeys: item.objective_keys ?? [],
      metadata: item.metadata ?? {},
      provenance: item.provenance ?? {},
      downloadedAt: new Date().toISOString(),
    });
  }
  try {
    await options.save(toSave, options.userId);
    result.downloaded = toSave.length;
  } catch {
    result.failed += toSave.length;
  }
  return result;
}
