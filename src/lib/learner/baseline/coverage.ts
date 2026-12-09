/**
 * Strict curriculum coverage gate for the first baseline pilot.
 *
 * This is deliberately an allow-list, not fuzzy topic matching. A deterministic
 * generator may only contribute evidence when its topic is explicitly mapped
 * to a verified knowledge record in the learner's exact curriculum.
 */

export interface BaselineCurriculumTopic {
  knowledge_key: string | null;
  title: string;
  status: string;
  provenance: Record<string, unknown> | null;
}

export type BaselineCoverageResult =
  | { available: true; knowledgeKey: string; curriculumTopic: string }
  | { available: false; reason: "UNSUPPORTED_CURRICULUM" | "UNSUPPORTED_TOPIC" | "TOPIC_NOT_VERIFIED" | "AMBIGUOUS_TOPIC" };

const CAMBRIDGE_9702_TOPIC_KEYS: Readonly<Record<string, string>> = {
  "Kinematics": "topic|2",
  "Dynamics": "topic|3",
  "Work, energy and power": "topic|5",
  "Deformation of solids": "topic|6",
  "Waves": "topic|7",
  "Scalars and vectors": "topic|1.4",
  "Circular motion": "topic|12",
  "Temperature": "topic|14",
  "Radioactive decay": "topic|23.2",
  "Practical skills: uncertainty and measurements": "topic|1.3",
};

/**
 * Only the explicitly audited Cambridge International AS & A Level Physics
 * 9702 (2025–2027) curriculum is admitted in this pilot.
 */
export function resolveBaselineGeneratorTopic(
  syllabusId: string,
  generatorTopic: string,
  records: BaselineCurriculumTopic[],
): BaselineCoverageResult {
  if (syllabusId !== "cambridge-9702") {
    return { available: false, reason: "UNSUPPORTED_CURRICULUM" };
  }

  const knowledgeKey = CAMBRIDGE_9702_TOPIC_KEYS[generatorTopic];
  if (!knowledgeKey) return { available: false, reason: "UNSUPPORTED_TOPIC" };

  const matches = records.filter((record) => record.knowledge_key === knowledgeKey);
  if (matches.length > 1) return { available: false, reason: "AMBIGUOUS_TOPIC" };

  const record = matches[0];
  if (
    !record ||
    record.status !== "verified" ||
    record.provenance?.mappingStatus !== "verified" ||
    record.provenance?.authority !== "Cambridge International"
  ) {
    return { available: false, reason: "TOPIC_NOT_VERIFIED" };
  }

  return {
    available: true,
    knowledgeKey,
    curriculumTopic: record.title,
  };
}
