import type { OfflineLesson } from "./storage";

type PublishedAsset = {
  id: string;
  asset_type: string;
  asset_version: number;
  title: string;
  subject_id: string;
  topic_key?: string | null;
  content: unknown;
  published_at?: string | null;
  updated_at?: string | null;
};

export type PublishedAssetProvisionResult = {
  lessonIds: string[];
  lessonRoutes: string[];
  total: number;
  eligible: number;
  downloaded: number;
  alreadyReady: number;
  unsupported: number;
  failed: number;
};

function displaySubject(subjectId: string): string {
  const labels: Record<string, string> = {
    "computer-science": "Computer Science",
    mathematics: "Mathematics",
    physics: "Physics",
    biology: "Biology",
    chemistry: "Chemistry",
  };
  return labels[subjectId] ?? subjectId.replace(/(^|[-_])([a-z])/g, (_, separator: string, letter: string) =>
    `${separator ? " " : ""}${letter.toUpperCase()}`
  );
}

function blocksFromContent(content: unknown): Array<Record<string, unknown>> | null {
  const candidate = Array.isArray(content)
    ? content
    : content && typeof content === "object" && !Array.isArray(content) &&
        Array.isArray((content as Record<string, unknown>).blocks)
      ? (content as Record<string, unknown>).blocks as unknown[]
      : null;
  if (!candidate?.length || !candidate.every((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const block = value as Record<string, unknown>;
    return typeof block.type === "string" && typeof block.content === "string";
  })) return null;
  return candidate as Array<Record<string, unknown>>;
}

/** Downloads only approved lesson assets whose block format is directly renderable by Learn. */
export async function provisionPublishedLessons(options: {
  userId: string;
  accessToken: string;
  fetcher?: typeof fetch;
  isReady: (lesson: OfflineLesson, userId: string) => Promise<boolean>;
  download: (lesson: OfflineLesson, userId: string) => Promise<void>;
}): Promise<PublishedAssetProvisionResult> {
  if (!options.userId || !options.accessToken) {
    throw new Error("A signed-in learner is required for published lesson provisioning.");
  }

  const fetcher = options.fetcher ?? fetch;
  const assets: PublishedAsset[] = [];
  let offset = 0;
  let total = 0;
  let pageCount = 0;

  while (true) {
    const response = await fetcher(`/api/curriculum/offline?offset=${offset}&limit=100`, {
      method: "GET",
      headers: { Authorization: `Bearer ${options.accessToken}`, Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Could not load published lessons (${response.status}).`);
    const payload = await response.json() as {
      assets?: unknown;
      assetPage?: { offset?: number; limit?: number; total?: number; hasMore?: boolean };
    };
    const page = payload.assetPage;
    if (!Array.isArray(payload.assets) || !page || page.offset !== offset || page.limit !== 100 ||
        !Number.isSafeInteger(page.total) || typeof page.hasMore !== "boolean") {
      throw new Error("The published lesson catalogue response was incomplete.");
    }
    assets.push(...payload.assets as PublishedAsset[]);
    total = page.total as number;
    pageCount += 1;
    if (!page.hasMore) break;
    if (pageCount >= 10_000) throw new Error("The published lesson catalogue could not be completely paginated.");
    offset += 100;
  }
  if (assets.length !== total) throw new Error("Not all published lesson pages were received.");

  const lessons: OfflineLesson[] = [];
  const result: PublishedAssetProvisionResult = {
    lessonIds: [],
    lessonRoutes: [],
    total, eligible: 0, downloaded: 0, alreadyReady: 0, unsupported: 0, failed: 0,
  };
  for (const asset of assets) {
    if (!asset || asset.asset_type !== "lesson") continue;
    const blocks = blocksFromContent(asset.content);
    if (typeof asset.id !== "string" || typeof asset.title !== "string" ||
        typeof asset.subject_id !== "string" || !blocks) {
      result.unsupported += 1;
      continue;
    }
    lessons.push({
      id: asset.id,
      ownerUserId: options.userId,
      title: asset.title,
      subject: displaySubject(asset.subject_id),
      topic: asset.topic_key ?? undefined,
      description: "Published, reviewed curriculum lesson.",
      difficulty: "medium",
      blocks,
      sourceType: "published-curriculum",
      sourceAssetVersion: Number.isSafeInteger(asset.asset_version) ? asset.asset_version : 1,
      sourceUpdatedAt: asset.updated_at ?? asset.published_at ?? undefined,
      downloadedAt: new Date().toISOString(),
      size: new TextEncoder().encode(JSON.stringify(asset)).byteLength,
    });
  }

  result.eligible = lessons.length;
  result.lessonIds = lessons.map((lesson) => lesson.id);
  result.lessonRoutes = lessons.map((lesson) => `/learn/${lesson.id}`);
  let cursor = 0;
  const worker = async () => {
    while (cursor < lessons.length) {
      const lesson = lessons[cursor++];
      try {
        if (await options.isReady(lesson, options.userId)) {
          result.alreadyReady += 1;
          continue;
        }
        await options.download(lesson, options.userId);
        result.downloaded += 1;
      } catch {
        result.failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(2, lessons.length) }, worker));
  return result;
}
