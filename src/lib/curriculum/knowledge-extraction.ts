import type {
  CurriculumKnowledgeIdentity,
  CurriculumKnowledgeItem,
  CurriculumKnowledgeKind,
  CurriculumKnowledgeProvenance,
} from "./knowledge";

export interface CurriculumExtractionProfile {
  topicHeadings?: string[];
  sectionKinds?: Record<string, CurriculumKnowledgeKind>;
  objectiveCodePattern?: string;
  assessmentPatterns?: RegExp[];
  paperPatterns?: RegExp[];
  terminologyHeadings?: string[];
  cambridgeNumberedLearningOutcomes?: boolean;
  cambridgeBulletLearningOutcomes?: boolean;
  cambridgeNumberedCandidateOutcomes?: boolean;
}

const DEFAULT_SECTION_KINDS: Record<string, CurriculumKnowledgeKind> = {
  topics: "topic",
  "content overview": "content_scope",
  content: "content_scope",
  competencies: "competency",
  "learning outcomes": "learning_outcome",
  "learning objectives": "objective",
  assessment: "assessment_requirement",
  "assessment objectives": "assessment_requirement",
  "examination format": "examination_format",
  "paper structure": "paper_component",
  "practical activities": "practical_activity",
  "project requirements": "project_requirement",
  prerequisites: "prerequisite",
  progression: "progression",
  terminology: "terminology",
  definitions: "terminology",
  resources: "resource",
  guidance: "guidance",
  notes: "note",
  constraints: "constraint",
};

function normalizeHeading(value: string): string {
  return value.replace(/^[\s\d.()_-]+/, "").replace(/[\s:.-]+$/, "").replace(/[’‘]/g, "'").trim().toLowerCase();
}

interface HeadingInfo {
  normalized: string;
  level: number;
  raw: string;
}

function headingInfo(line: string): HeadingInfo | null {
  const cleaned = line.replace(/^#+\s*/, "").trim();
  const match = cleaned.match(/^(?:(\d+(?:\.\d+)*?)[.)]?\s+)?([A-Za-z][A-Za-z0-9 ,./&'’()_–—-]{2,100})\s*:?$/);
  if (!match) return null;
  const level = match[1] ? match[1].split(".").length : 1;
  return { normalized: normalizeHeading(match[2]), level, raw: cleaned };
}

function isHeading(line: string, profile: CurriculumExtractionProfile): HeadingInfo | null {
  const info = headingInfo(line);
  if (!info) return null;
  const allowed = new Set([
    ...Object.keys(DEFAULT_SECTION_KINDS),
    ...Object.keys(profile.sectionKinds ?? {}).map(normalizeHeading),
    ...(profile.topicHeadings ?? []).map(normalizeHeading),
    ...(profile.terminologyHeadings ?? []).map(normalizeHeading),
  ]);
  const numberedSubtopic = profile.cambridgeBulletLearningOutcomes && /^\d{1,2}\.\d{1,2}\s+/.test(info.raw);
  return allowed.has(info.normalized) || numberedSubtopic ? info : null;
}

function getBiologyCurriculumStage(identity: CurriculumKnowledgeIdentity, topicCode?: string | null): string | undefined {
  if (identity.boardId !== "cambridge" || identity.subjectId !== "biology" || identity.syllabusId !== "cambridge-9700" || identity.syllabusVersion !== "2028-2030" || !topicCode) return undefined;
  const number = Number(topicCode.split(".")[0]);
  if (!Number.isInteger(number) || number < 1 || number > 19) return undefined;
  return number <= 11 ? "as_level_core" : "a_level_extension";
}

function makeItem(
  kind: CurriculumKnowledgeKind,
  title: string,
  content: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  index: number,
  extra: Partial<CurriculumKnowledgeItem> = {},
): CurriculumKnowledgeItem {
  return {
    id: crypto.randomUUID(),
    kind,
    code: extra.code,
    title: title || `${kind} ${index + 1}`,
    content,
    status: "draft",
    identity,
    provenance,
    ...extra,
  };
}

function extractSectionBlocks(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  profile: CurriculumExtractionProfile,
): CurriculumKnowledgeItem[] {
  const lines = text.split(/\r?\n/);
  const items: CurriculumKnowledgeItem[] = [];
  let currentHeading: HeadingInfo | null = null;
  let currentHeadingLine = 0;
  let buffer: string[] = [];
  const topicStack: Array<{ level: number; id: string; key: string }> = [];

  const flush = (endLine: number) => {
    if (!currentHeading) return;
    const content = buffer.join(" ").replace(/\s+/g, " ").trim();
    // Cambridge Biology learning outcomes are parsed below into individually
    // numbered records. Avoid emitting the whole block as one generic outcome.
    if (profile.cambridgeNumberedLearningOutcomes && currentHeading.normalized === "learning outcomes") return;
    const kind = profile.sectionKinds?.[currentHeading.normalized] ?? DEFAULT_SECTION_KINDS[currentHeading.normalized] ?? (profile.cambridgeBulletLearningOutcomes && currentHeading.level > 1 ? "topic" : undefined);
    if (!kind || (!content && kind !== "topic")) return;
    // Topic headings are useful draft structure even when a source extractor
    // has not attached body text yet. Keep the title as a non-empty placeholder
    // so downstream knowledge records remain valid and reviewable.
    const sectionContent = content || currentHeading.raw;
    // Remove previous siblings before resolving the parent, or same-level topics
    // become incorrectly nested beneath the preceding topic.
    const preserveTopicContext = kind === "guidance" || kind === "note" || kind === "learning_outcome";
    if (!preserveTopicContext) {
      while (topicStack.length && topicStack[topicStack.length - 1].level >= currentHeading.level) topicStack.pop();
    }
    const parent = topicStack.length ? topicStack[topicStack.length - 1] : undefined;
    const chunks = kind === "topic" ? [sectionContent] : sectionContent.split(/\s*;\s*|(?<=\.)\s+(?=\d+\.\s)/).filter(Boolean);
    chunks.forEach((chunk, index) => {
      const headingTitle = currentHeading!.raw;
      const item = makeItem(kind, headingTitle, chunk.trim(), identity, {
        ...provenance,
        sectionOrPage: provenance.sectionOrPage ?? `${headingTitle} (lines ${currentHeadingLine}-${endLine})`,
      }, index, {
        parentId: parent?.id,
        metadata: {
          extraction: "section",
          section: currentHeading!.normalized,
          heading: headingTitle,
          headingLevel: currentHeading!.level,
          lineStart: currentHeadingLine,
          lineEnd: endLine,
          chunkIndex: index,
          parentKnowledgeKey: parent?.key ?? null,
          ...(kind === "topic" ? { curriculumStage: getBiologyCurriculumStage(identity, headingTitle.match(/^(\d{1,2})\s+/)?.[1]) } : {}),
          stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, kind, headingTitle, chunk.trim()].join("|"),
        },
      });
      items.push(item);

      if (kind === "topic") {
        const key = `${kind}||${currentHeading!.normalized}`;
        topicStack.push({ level: currentHeading!.level, id: item.id, key });
      }
    });
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const heading = isHeading(line, profile);
    if (heading) {
      flush(index);
      currentHeading = heading;
      currentHeadingLine = index + 1;
      buffer = [];
      continue;
    }
    if (currentHeading) buffer.push(line.trim());
  }
  flush(lines.length);
  return items;
}

function extractNumberedObjectives(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  pattern?: string,
): CurriculumKnowledgeItem[] {
  if (!pattern) return [];
  const regex = new RegExp(pattern);
  const lines = text.split(/\r?\n/);
  const items: CurriculumKnowledgeItem[] = [];
  let current: CurriculumKnowledgeItem | null = null;
  let startLine = 0;

  const flush = (endLine: number) => {
    if (!current) return;
    current.content = current.content.replace(/\s+/g, " ").trim();
    current.title = current.content;
    current.provenance = {
      ...current.provenance,
      sectionOrPage: current.provenance.sectionOrPage ?? `lines ${startLine}-${endLine}`,
    };
    current.metadata = {
      ...(current.metadata ?? {}),
      lineStart: startLine,
      lineEnd: endLine,
      stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "objective", current.code ?? current.title].join("|"),
    };
    items.push(current);
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    const match = line.match(/^(\d+(?:\.\d+)+)\s+(.*)$/);
    if (match && regex.test(match[1])) {
      flush(index);
      startLine = index + 1;
      current = makeItem("objective", match[2], match[2], identity, provenance, items.length, {
        code: match[1],
        metadata: { extraction: "numbered-objective", lineStart: startLine },
      });
    } else if (current && line) {
      current.content += ` ${line}`;
    }
  }
  flush(lines.length);
  return items;
}

function extractPatternLines(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  patterns: RegExp[] | undefined,
  kind: CurriculumKnowledgeKind,
): CurriculumKnowledgeItem[] {
  if (!patterns?.length) return [];
  return text.split(/\r?\n/).flatMap((line, index) => {
    const value = line.trim();
    if (!value || !patterns.some((pattern) => pattern.test(value))) return [];
    return [makeItem(kind, value.slice(0, 120), value, identity, provenance, index, {
      metadata: {
        extraction: "pattern",
        line: index + 1,
        stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, kind, value].join("|"),
      },
    })];
  });
}



function extractCambridgeBulletLearningOutcomes(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  topics: CurriculumKnowledgeItem[],
): CurriculumKnowledgeItem[] {
  const topicByCode = new Map<string, CurriculumKnowledgeItem>();
  for (const topic of topics) {
    const match = topic.title.match(/^(\d{1,2}\.\d{1,2})\s+/);
    if (match) topicByCode.set(match[1], topic);
  }
  const lines = text.split(/\r?\n/);
  const items: CurriculumKnowledgeItem[] = [];
  let currentTopic: CurriculumKnowledgeItem | undefined;
  let inOutcomes = false;
  let currentOutcome: CurriculumKnowledgeItem | undefined;
  let startLine = 0;
  const flush = (endLine: number) => {
    if (!currentOutcome) return;
    currentOutcome.content = currentOutcome.content.replace(/\s+/g, " ").trim();
    currentOutcome.title = currentOutcome.content;
    currentOutcome.provenance = { ...currentOutcome.provenance, sectionOrPage: provenance.sectionOrPage ?? `Outcome ${currentOutcome.code}` };
    currentOutcome.metadata = { ...(currentOutcome.metadata ?? {}), lineStart: startLine, lineEnd: endLine };
    items.push(currentOutcome);
    currentOutcome = undefined;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    const subtopic = line.match(/^(\d{1,2}\.\d{1,2})\s+(.+)$/);
    if (subtopic) {
      flush(index);
      currentTopic = topicByCode.get(subtopic[1]);
      inOutcomes = false;
      continue;
    }
    if (/^Candidates should be able to:?$/i.test(line)) {
      flush(index);
      inOutcomes = Boolean(currentTopic);
      continue;
    }
    if (/^(?:Notes(?: and examples)?|Notes and guidance|Additional guidance)$/i.test(line)) {
      flush(index);
      inOutcomes = false;
      continue;
    }
    if (!inOutcomes || !currentTopic) continue;
    const bullet = line.match(/^[•●▪]\s*(.+)$/);
    if (bullet) {
      flush(index);
      const ordinal = items.filter((item) => item.parentId === currentTopic?.id).length + 1;
      const topicCode = currentTopic.title.match(/^(\d{1,2}\.\d{1,2})\s+/)?.[1] ?? currentTopic.code;
      if (!topicCode) continue;
      const code = `${topicCode}.${ordinal}`;
      startLine = index + 1;
      currentOutcome = makeItem("learning_outcome", bullet[1], bullet[1], identity, provenance, items.length, {
        code,
        parentId: currentTopic.id,
        metadata: {
          extraction: "cambridge-bullet-learning-outcome",
          stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "learning-outcome", code].join("|"),
        },
      });
      continue;
    }
    if (currentOutcome) currentOutcome.content += ` ${line.replace(/^[–—-]\s*/, "")}`;
  }
  flush(lines.length);
  return items;
}

function extractCambridgeNumberedCandidateOutcomes(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  topics: CurriculumKnowledgeItem[],
): CurriculumKnowledgeItem[] {
  const topicByTitle = new Map(topics.map((topic) => [topic.title.trim().toLowerCase(), topic]));
  const subtopicByCode = new Map(
    topics.flatMap((topic) => {
      const match = topic.title.match(/^(\d{1,2}\.\d{1,2})\s+/);
      return match ? [[match[1], topic] as const] : [];
    }),
  );
  const lines = text.split(/\r?\n/);
  const items: CurriculumKnowledgeItem[] = [];
  let currentSubtopic: CurriculumKnowledgeItem | undefined;
  let currentTopic: CurriculumKnowledgeItem | undefined;
  let inOutcomes = false;
  let currentOutcome: CurriculumKnowledgeItem | undefined;

  const flush = () => {
    if (!currentOutcome) return;
    currentOutcome.content = currentOutcome.content.replace(/\s+/g, " ").trim();
    currentOutcome.title = currentOutcome.content;
    items.push(currentOutcome);
    currentOutcome = undefined;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const topLevel = line.match(/^(\d{1,2})\s+(.+)$/);
    if (topLevel) {
      const topic = topicByTitle.get(line.toLowerCase());
      if (topic && currentTopic?.id !== topic.id) {
        flush();
        currentTopic = topic;
        currentSubtopic = undefined;
        inOutcomes = false;
        continue;
      }
    }

    const subtopic = line.match(/^(\d{1,2}\.\d{1,2})\s+(.+)$/);
    if (subtopic) {
      flush();
      currentSubtopic = subtopicByCode.get(subtopic[1]);
      currentTopic = currentSubtopic?.parentId
        ? topics.find((topic) => topic.id === currentSubtopic?.parentId)
        : currentTopic;
      inOutcomes = false;
      continue;
    }

    if (/^Candidates should be able to:?$/i.test(line)) {
      flush();
      inOutcomes = Boolean(currentSubtopic);
      continue;
    }

    if (/^(?:Notes(?: and examples)?|Notes and guidance|Additional guidance)$/i.test(line)) {
      flush();
      inOutcomes = false;
      continue;
    }

    if (!inOutcomes || !currentSubtopic) continue;

    const numberedOutcome = line.match(/^(\d{1,2})\s+(.+)$/);
    if (numberedOutcome) {
      flush();
      const topicCode = currentSubtopic.title.match(/^(\d{1,2}\.\d{1,2})\s+/)?.[1];
      if (!topicCode) continue;
      const code = topicCode + "." + numberedOutcome[1];
      currentOutcome = makeItem("learning_outcome", numberedOutcome[2], numberedOutcome[2], identity, provenance, items.length, {
        code,
        parentId: currentSubtopic.id,
        metadata: {
          extraction: "cambridge-numbered-candidate-outcome",
          stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "learning-outcome", code].join("|"),
          topicCode: currentTopic?.title.match(/^(\d{1,2})/)?.[1] ?? null,
        },
      });
      continue;
    }

    if (currentOutcome) currentOutcome.content += " " + line.replace(/^[•●▪–—-]\s*/, "");
  }

  flush();
  return items;
}

function extractCambridgePracticalAssessment(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
): CurriculumKnowledgeItem[] {
  const lines = text.split(/\r?\n/);
  const sections: Array<{ code: string; title: string; content: string[] }> = [];
  const overviewLines: string[] = [];
  let current: (typeof sections)[number] | undefined;
  let collectingOverview = false;

  const flush = () => {
    if (current && current.content.length) sections.push(current);
    current = undefined;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^(?:\d+(?:\.\d+)?\s+)?Practical assessment$/i.test(line)) {
      flush();
      collectingOverview = true;
      continue;
    }
    if (/^Paper\s*3(?:\s*[–-]\s*Advanced Practical Skills)?$/i.test(line)) {
      flush();
      collectingOverview = false;
      current = { code: "P3", title: "Paper 3 – Advanced Practical Skills", content: [] };
      continue;
    }
    if (/^Paper\s*5(?:\s*[–-].*)?$/i.test(line)) {
      flush();
      collectingOverview = false;
      current = { code: "P5", title: "Paper 5 – Planning, Analysis and Evaluation", content: [] };
      continue;
    }
    if (/^Safety in the laboratory$/i.test(line)) {
      flush();
      collectingOverview = false;
      continue;
    }

    const cleaned = line.replace(/^[•●▪–-]\s*/, "");
    if (current) current.content.push(cleaned);
    else if (collectingOverview) overviewLines.push(cleaned);
  }
  flush();

  const items: CurriculumKnowledgeItem[] = [];
  const overviewContent = overviewLines.join(" ").replace(/\s+/g, " ").trim();
  const overview = overviewContent
    ? makeItem(
        "practical_activity",
        "Practical assessment overview",
        overviewContent,
        identity,
        { ...provenance, sectionOrPage: provenance.sectionOrPage ?? "Practical assessment" },
        0,
        {
          code: "PRACTICAL-OVERVIEW",
          metadata: {
            extraction: "cambridge-practical-assessment-overview",
            stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "practical-assessment-overview"].join("|"),
          },
        },
      )
    : undefined;
  if (overview) items.push(overview);

  const paperSkills: Record<string, string[]> = {
    P3: [
      "manipulation, measurement and observation",
      "decisions relating to measurements and observations",
      "collection of data and observations",
      "presentation of data and observations",
      "recording data and observations",
      "display of calculation and reasoning",
      "layout of data and observations",
      "analysis, conclusions and evaluation",
      "interpreting data and observations",
      "drawing conclusions",
      "identifying sources of error and suggesting improvements",
    ],
    P5: [
      "planning",
      "defining the problem",
      "methods",
      "analysis, conclusions and evaluation",
      "dealing with data",
      "conclusions",
      "evaluation",
    ],
  };

  sections.forEach((section, index) => {
    const content = section.content.join(" ").replace(/\s+/g, " ").trim();
    const parent = makeItem(
      "assessment_requirement",
      section.title,
      content,
      identity,
      { ...provenance, sectionOrPage: provenance.sectionOrPage ?? section.title },
      index,
      {
        code: section.code,
        metadata: {
          extraction: "cambridge-practical-assessment",
          stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "practical-assessment", section.code].join("|"),
          paper: section.code,
        },
        parentId: overview?.id,
      },
    );
    items.push(parent);

    for (const label of paperSkills[section.code] ?? []) {
      const escapedLabel = label.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
      if (!new RegExp(escapedLabel, "i").test(content)) continue;
      items.push(makeItem(
        "skill",
        label[0].toUpperCase() + label.slice(1),
        label,
        identity,
        { ...provenance, sectionOrPage: section.title },
        items.length,
        {
          code: section.code + "-" + label.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, ""),
          parentId: parent.id,
          metadata: {
            extraction: "cambridge-practical-skill",
            paper: section.code,
            stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "practical-skill", section.code, label].join("|"),
          },
        },
      ));
    }
  });

  return items;
}
function extractCambridgePracticalSkillExpectations(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  paperItems: CurriculumKnowledgeItem[],
): CurriculumKnowledgeItem[] {
  const paperByCode = new Map(
    paperItems
      .filter((item) => item.metadata?.extraction === "cambridge-practical-assessment")
      .map((item) => [String(item.code), item]),
  );
  const allowedGroups: Record<string, Set<string>> = {
    P3: new Set([
      "decisions relating to measurements and observations",
      "collection of data and observations",
      "recording data and observations",
      "display of calculation and reasoning",
      "layout of data and observations",
      "interpreting data and observations",
      "drawing conclusions",
      "identifying sources of error and suggesting improvements",
    ]),
    P5: new Set(["defining the problem", "methods", "dealing with data", "conclusions", "evaluation"]),
  };
  const lines = text.split(/\r?\n/);
  const items: CurriculumKnowledgeItem[] = [];
  let paper: "P3" | "P5" | undefined;
  let inExpectations = false;
  let group: string | undefined;
  let current: CurriculumKnowledgeItem | undefined;

  const flush = () => {
    if (!current) return;
    current.content = current.content.replace(/\s+/g, " ").trim();
    current.title = current.content.length > 110 ? current.content.slice(0, 107) + "…" : current.content;
    items.push(current);
    current = undefined;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const expectationHeader = line
      .replace(/^#+\s*/, "")
      .match(/^Expectations for each skill \(Paper\s*(3|5)\)$/i);
    if (expectationHeader) {
      flush();
      paper = expectationHeader[1] === "3" ? "P3" : "P5";
      inExpectations = true;
      group = undefined;
      continue;
    }

    if (/^#\s/.test(line) && inExpectations) {
      flush();
      inExpectations = false;
      group = undefined;
      paper = undefined;
      continue;
    }
    if (!inExpectations || !paper) continue;

    const heading = line.replace(/^#+\s*/, "").toLowerCase();
    if (allowedGroups[paper].has(heading)) {
      flush();
      group = heading;
      continue;
    }
    if (!group) continue;

    const nestedBullet = rawLine.match(/^\s{2,}[-•●▪]\s+(.+)$/);
    if (nestedBullet && current) {
      current.content = current.content + " " + nestedBullet[1];
      continue;
    }

    const bullet = line.match(/^(?:[-•●▪]\s+)(.+)$/);
    if (bullet) {
      flush();
      const parent = paperByCode.get(paper);
      if (!parent) continue;
      const groupCode = group.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
      const ordinal = items.filter(
        (item) => item.parentId === parent.id && item.metadata?.skillGroup === group,
      ).length + 1;
      const code = paper + "-EXPECT-" + groupCode + "-" + String(ordinal).padStart(2, "0");
      current = makeItem(
        "skill",
        bullet[1],
        bullet[1],
        identity,
        { ...provenance, sectionOrPage: "Paper " + paper.slice(1) + ": " + group },
        items.length,
        {
          code,
          parentId: parent.id,
          metadata: {
            extraction: "cambridge-practical-skill-expectation",
            paper,
            skillGroup: group,
            stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "practical-skill-expectation", paper, group, ordinal].join("|"),
          },
        },
      );
      continue;
    }

    if (current && !/^Back to contents page$/i.test(line) && !/^www\./i.test(line) && !/^When using\b/i.test(line) && !/:\s*$/.test(line)) {
      current.content = current.content + " " + line.replace(/^[-•●▪]\s*/, "");
    }
  }

  flush();
  return items;
}

function extractCambridgeNumberedLearningOutcomes(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  topics: CurriculumKnowledgeItem[],
): CurriculumKnowledgeItem[] {
  const lines = text.split(/\r?\n/);
  const topicByCode = new Map<string, CurriculumKnowledgeItem>();
  for (const topic of topics) {
    const match = topic.title.match(/^(\d{1,2})\s+/);
    if (match) topicByCode.set(match[1], topic);
  }

  const items: CurriculumKnowledgeItem[] = [];
  let currentTopic: CurriculumKnowledgeItem | undefined;
  let currentSubtopic: CurriculumKnowledgeItem | undefined;
  let inLearningOutcomes = false;
  let currentOutcome: CurriculumKnowledgeItem | undefined;
  let subtopicHeading: { code: string; title: string } | undefined;

  const flushOutcome = () => {
    if (!currentOutcome) return;
    currentOutcome.content = currentOutcome.content.replace(/\s+/g, " ").trim();
    currentOutcome.title = currentOutcome.content;
    items.push(currentOutcome);
    currentOutcome = undefined;
  };
  const flushSubtopic = () => {
    flushOutcome();
    if (currentSubtopic) items.push(currentSubtopic);
    currentSubtopic = undefined;
  };
  const makeSubtopic = (code: string, title: string) => {
    flushSubtopic();
    const parentCode = code.split(".")[0];
    currentTopic = topicByCode.get(parentCode);
    currentSubtopic = makeItem("topic", title, title, identity, {
      ...provenance,
      sectionOrPage: provenance.sectionOrPage ?? `Topic ${code}`,
    }, items.length, {
      code,
      parentId: currentTopic?.id,
      metadata: {
        extraction: "cambridge-subtopic",
        stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "subtopic", code].join("|"),
        parentTopicCode: parentCode,
        curriculumStage: currentTopic?.metadata?.curriculumStage ?? getBiologyCurriculumStage(identity, parentCode),
      },
    });
    inLearningOutcomes = false;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;

    // A new top-level topic ends the previous topic's learning-outcome
    // section. Otherwise its number can be mistaken for another outcome.
    const topicHeadingMatch = line.match(/^(\d{1,2})\s+(.+)$/);
    if (
      topicHeadingMatch &&
      topicByCode.get(topicHeadingMatch[1])?.title.trim().toLowerCase() === line.toLowerCase() &&
      currentSubtopic?.code?.split(".")[0] !== topicHeadingMatch[1]
    ) {
      flushSubtopic();
      inLearningOutcomes = false;
      continue;
    }

    const subtopicMatch = line.match(/^(\d{1,2}\.\d{1,2})\s+(.+)$/);
    if (subtopicMatch) {
      const headingTitle = subtopicMatch[2].replace(/\s*\(continued\)$/i, "").trim();
      if (currentSubtopic?.code === subtopicMatch[1]) {
        // PDF page breaks can repeat a subtopic heading with a continued marker.
        inLearningOutcomes = false;
        continue;
      }
      makeSubtopic(subtopicMatch[1], headingTitle);
      continue;
    }

    if (!inLearningOutcomes && currentSubtopic && /^[a-z(]/.test(line) &&
        !/^(?:Candidates should be able to:|Learning outcomes)$/i.test(line) &&
        currentSubtopic.title.length < 140) {
      // Cambridge PDF text extraction sometimes wraps subtopic headings.
      currentSubtopic.title = `${currentSubtopic.title} ${line}`.replace(/\s+/g, " ").trim();
      currentSubtopic.content = currentSubtopic.title;
      continue;
    }

    if (/^Learning outcomes$/i.test(line)) {
      flushOutcome();
      inLearningOutcomes = true;
      continue;
    }

    if (inLearningOutcomes && currentSubtopic) {
      const outcomeMatch = line.match(/^(\d{1,2})\s+(.+)$/);
      if (outcomeMatch) {
        flushOutcome();
        const code = `${currentSubtopic.code}.${outcomeMatch[1]}`;
        currentOutcome = makeItem("learning_outcome", outcomeMatch[2], outcomeMatch[2], identity, {
          ...provenance,
          sectionOrPage: provenance.sectionOrPage ?? `Outcome ${code}`,
        }, items.length, {
          code,
          parentId: currentSubtopic.id,
          metadata: {
            extraction: "cambridge-numbered-learning-outcome",
            stableKey: [identity.boardId, identity.qualificationId, identity.syllabusId, identity.syllabusVersion, identity.subjectId, "learning_outcome", code].join("|"),
            topicCode: currentTopic?.code ?? currentTopic?.title.match(/^(\d{1,2})/)?.[1] ?? null,
            curriculumStage: currentTopic?.metadata?.curriculumStage ?? getBiologyCurriculumStage(identity, currentTopic?.code ?? currentTopic?.title.match(/^(\d{1,2})/)?.[1]),
          },
        });
      } else if (currentOutcome) {
        currentOutcome.content += ` ${line.replace(/^[•●▪–-]\s*/, "")}`;
      }
    }
  }

  flushSubtopic();
  return items;
}

export function extractCurriculumKnowledge(
  text: string,
  identity: CurriculumKnowledgeIdentity,
  provenance: CurriculumKnowledgeProvenance,
  profile: CurriculumExtractionProfile = {},
): CurriculumKnowledgeItem[] {
  const sectionItems = extractSectionBlocks(text, identity, provenance, profile);
  const bulletLearningOutcomes = profile.cambridgeBulletLearningOutcomes
    ? extractCambridgeBulletLearningOutcomes(text, identity, provenance, sectionItems.filter((item) => item.kind === "topic"))
    : [];
  const numberedCandidateOutcomes = profile.cambridgeNumberedCandidateOutcomes
    ? extractCambridgeNumberedCandidateOutcomes(text, identity, provenance, sectionItems.filter((item) => item.kind === "topic"))
    : [];
  const biologyStructure = profile.cambridgeNumberedLearningOutcomes
    ? extractCambridgeNumberedLearningOutcomes(text, identity, provenance, sectionItems.filter((item) => item.kind === "topic"))
    : [];
  const practicalAssessment = profile.cambridgeNumberedLearningOutcomes
    ? extractCambridgePracticalAssessment(text, identity, provenance)
    : [];
  const practicalSkillExpectations = profile.cambridgeNumberedLearningOutcomes
    ? extractCambridgePracticalSkillExpectations(text, identity, provenance, practicalAssessment)
    : [];
  const objectives = extractNumberedObjectives(text, identity, provenance, profile.objectiveCodePattern);
  const assessments = extractPatternLines(text, identity, provenance, profile.assessmentPatterns, "assessment_requirement");
  const papers = extractPatternLines(text, identity, provenance, profile.paperPatterns, "paper_component");

  const seen = new Set<string>();
  return [...sectionItems, ...bulletLearningOutcomes, ...numberedCandidateOutcomes, ...biologyStructure, ...practicalAssessment, ...practicalSkillExpectations, ...objectives, ...assessments, ...papers].filter((item) => {
    const key = `${item.kind}:${item.code ?? ""}:${item.kind === "topic" ? item.title.toLowerCase() + ":" : ""}${item.content.toLowerCase().replace(/\s+/g, " ")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function groupKnowledgeByKind(items: CurriculumKnowledgeItem[]): Record<CurriculumKnowledgeKind, CurriculumKnowledgeItem[]> {
  return items.reduce((groups, item) => {
    (groups[item.kind] ??= []).push(item);
    return groups;
  }, {} as Record<CurriculumKnowledgeKind, CurriculumKnowledgeItem[]>);
}
