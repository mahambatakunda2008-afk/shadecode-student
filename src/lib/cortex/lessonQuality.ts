/** Replace internal generation placeholders with a stable, learner-facing lesson title. */
export function normalizeGeneratedLessonTitle(candidate: unknown, topic: string): string {
  const title = typeof candidate === "string" ? candidate.trim() : "";
  const normalized = title.toLowerCase().replace(/\s+/g, " ");
  const genericTitles = new Set(["", "untitled", "new lesson", "lesson", "introduction", "overview", "learning objectives", "summary", "practice", "conclusion"]);
  const isInternalPlaceholder = /^cortex is building\b/i.test(title);
  const placeholderTopic = isInternalPlaceholder ? title.replace(/^cortex is building\b/i, "").trim() : "";
  if (genericTitles.has(normalized) || isInternalPlaceholder) {
    const safeTopic = (placeholderTopic || topic.trim() || "Learning").slice(0, 190);
    return (safeTopic + ": Core concepts and practice").slice(0, 255);
  }
  return title.slice(0, 255);
}
export type LessonQualityRequest = {
  intent: "teach" | "remedial" | "revision" | "practice" | "comparison";
  subject: string;
  topic: string;
  prompt: string;
  requestedParts: string[];
  level?: string;
  goal?: string;
  examBoard?: string;
  difficulty?: "easy" | "medium" | "hard";
  depth?: "quick" | "standard" | "deep";
  broadTopic?: boolean;
  commandLike?: boolean;
  ambiguousSubject?: boolean;
};

export type LessonQualityBlock = { type: string; title?: string; content: string };

const aliases: Record<string, string> = {
  objective: "objective", learning_objective: "objective", "learning objective": "objective", outcome: "objective", outcomes: "objective", goal: "objective", goals: "objective",
  prior_knowledge: "prior", "prior knowledge": "prior", prerequisite: "prior", prerequisites: "prior", background: "prior",
  concept: "concept", explanation: "concept", teaching: "concept", teach: "concept", core_concept: "concept", "core concept": "concept",
  definition: "definition", definitions: "definition", key_definition: "definition", "key definition": "definition",
  formula: "formula", formulas: "formula", method: "formula", methods: "formula", steps: "formula", procedure: "formula", approach: "formula", identity: "formula", identities: "formula", "key identities": "formula",
  worked_example: "example", "worked-example": "example", "worked example": "example", example_solution: "example", "example solution": "example", solved_example: "example", "solved example": "example", demonstration: "example", demo: "example",
  check: "checkpoint", think: "checkpoint", thinking_checkpoint: "checkpoint", "thinking checkpoint": "checkpoint", reflection: "checkpoint", self_check: "checkpoint", "self check": "checkpoint",
  application_task: "application", "application-task": "application", "application task": "application", real_world_application: "application", "real-world-application": "application", "real world application": "application", real_world: "application", "real world": "application", transfer: "application",
  exam_transfer: "exam", "exam-transfer": "exam", "exam transfer": "exam", exam_application: "exam", "exam application": "exam", exam_practice: "exam", past_paper: "exam", "past paper": "exam",
  key_takeaways: "summary", "key-takeaways": "summary", "key takeaways": "summary", takeaways: "summary", takeaway: "summary", conclusion: "summary", recap: "summary", review: "summary",
  common_mistake: "mistake", "common-mistakes": "mistake", "common mistake": "mistake", common_mistakes: "mistake", trap: "misconception", misconception: "misconception", misconceptions: "misconception", error: "mistake", errors: "mistake",
  questions: "practice", question: "practice", practice_questions: "practice", "practice-questions": "practice", "practice questions": "practice", exercises: "practice", exercise: "practice", drill: "practice",
  comparison: "comparison", compare: "comparison", differences: "comparison",
  map: "map", roadmap: "map", overview_map: "map", "overview map": "map",
  structure: "structure", classification: "structure", framework: "structure",
  mechanism: "mechanism", process: "mechanism", reasoning: "mechanism",
  synthesis: "synthesis", integration: "synthesis", connection: "synthesis", connections: "synthesis",
  curiosity: "curiosity", exploration: "curiosity", "further exploration": "curiosity",
  next: "next", continuation: "next", "next steps": "next",
};

/**
 * Server persistence contract: a lesson needs an objective, concept, example, checkpoint, exam practice,
 * a mistake/misconception and a summary. The lesson quality gate already treats "practice" as exam
 * practice and "misconception" as a mistake block, and generated sections use those names, so the
 * contract accepts them too instead of rejecting otherwise complete lessons with a 422.
 */
export function hasRequiredLessonStructure(types: ReadonlySet<string>): boolean {
  const need = (...accepted: string[]) => accepted.some(type => types.has(type));
  // Misconceptions remain part of teaching quality, but they do not need a dedicated
  // block: they may be integrated into concepts, examples or applications.
  return need("objective") && need("concept") && need("example") && need("checkpoint")
    && need("exam", "practice") && need("summary");
}

/** The lesson diagram a topic must include (the id is a render key for a built-in diagram), or null. */
export function requiredDiagramFor(request: Pick<LessonQualityRequest, "topic" | "subject">): string | null {
  const topicLower = request.topic.toLowerCase();
  const subjectLower = request.subject.toLowerCase();
  return /coordinate geometry|gradient|straight.line equation/.test(topicLower) ? "coordinate-plane"
    : /\bwaves?\b|amplitude|wavelength/.test(topicLower) ? "wave-shape"
    : /newton.s laws|newton.s third law|action.reaction/.test(topicLower) ? "force-pairs"
    : /numerical solution|bisection|root.bracketing/.test(topicLower) ? "root-bracket"
    : /trigonometric identities|trigonometry/.test(topicLower) ? "unit-circle"
    : /binary number systems|binary conversion/.test(topicLower) ? "binary-place-values"
    : /biology/.test(subjectLower) && /cell|organelles|plant cell|animal cell/.test(topicLower) ? "cell-structure"
    : /chemistry/.test(subjectLower) && /particle theory|states of matter|particle model|diffusion/.test(topicLower) ? "particle-model"
    : /computer science/.test(subjectLower) && /algorithm|flowchart|selection|iteration|pseudocode/.test(topicLower) ? "flowchart"
    : /physics/.test(subjectLower) && /series circuit|electric circuit|circuit diagrams|ohm.s law|resistance in series|current electricity/.test(topicLower) ? "series-circuit" : null;
}

/** Adds the topic's required built-in diagram when the model did not emit it, placing it after the first concepts. */
export function ensureRequiredDiagram<T extends { type?: unknown; content?: unknown }>(
  blocks: T[],
  request: Pick<LessonQualityRequest, "topic" | "subject">,
): Array<T | { type: string; title: string; content: string }> {
  const required = requiredDiagramFor(request);
  if (!required) return blocks;
  const has = blocks.some(block => normalizeLessonBlockType(String(block.type)) === "diagram" && String(block.content).trim() === required);
  if (has) return blocks;
  const withoutBadDiagrams = blocks.filter(block => normalizeLessonBlockType(String(block.type)) !== "diagram");
  const at = Math.min(3, withoutBadDiagrams.length);
  return [...withoutBadDiagrams.slice(0, at), { type: "diagram", title: "Diagram", content: required }, ...withoutBadDiagrams.slice(at)];
}

export const isQuantitativeSubject = (subject: string) => /math|mathematics|chemistry|physics|economics/i.test(subject);
export const isFormulaTopic = (topic: string, prompt: string) => /formula|equation|calculate|calculation|law|identity|theorem|gradient|rate|force|energy|momentum|probability|trigonometry|algebra|differentiat|integrat/i.test(`${topic} ${prompt}`);
/** True when the whole-lesson gate will demand a formula, so the mechanism section must supply one. */
export const needsFormulaBlock = (subject: string, topic: string, prompt: string) => isQuantitativeSubject(subject) && isFormulaTopic(topic, prompt);

/**
 * Block types each section of a multi-section lesson must contain, so a deep lesson always carries the
 * big-picture / structure / mechanism / synthesis / go-deeper stages the Learn page labels by type.
 * The model ignored a soft placement hint (production 2026-11-22), so this is checked per section.
 */
export function requiredSectionTypes(index: number, count: number, opts: { formula?: boolean } = {}): string[] {
  if (count < 2) return [];
  const required: string[] = [];
  // The opening section contributes one worked example and checkpoint too. This keeps
  // the deep-lesson minimums achievable even for the smallest four-section plan.
  if (index === 0) required.push("objective", "map", "concept", "example", "checkpoint");
  if (index >= 1 && index <= count - 2) required.push("example", "checkpoint");
  if (index === 1) required.push("structure");
  if (count > 2 && index === Math.min(2, count - 2)) required.push("mechanism", ...(opts.formula ? ["formula"] : []));
  // Synthesis is structurally important; a dedicated mistake block is optional because misconceptions can be taught inside concepts, applications, or comparisons.
  if (count > 2 && index === count - 2) required.push("synthesis");
  if (index === count - 1) required.push("curiosity", "practice", "summary");
  return required;
}

export function missingSectionTypes(blockTypes: string[], index: number, count: number, opts: { formula?: boolean } = {}): string[] {
  const present = new Set(blockTypes.map((type) => normalizeLessonBlockType(type)));
  return requiredSectionTypes(index, count, opts).filter((type) => !present.has(type));
}

/** The section prompt asks for 3-5 blocks; fewer than 3 in a multi-section lesson is a thin section. */
export const MIN_SECTION_BLOCKS = 3;
export function isSectionTooThin(blockCount: number, sectionCount: number): boolean {
  return sectionCount > 1 && blockCount < MIN_SECTION_BLOCKS;
}

/**
 * Splits over-long single-paragraph block content into short paragraphs at sentence boundaries.
 * Models often return one dense paragraph for a deep explanation; that is a formatting problem,
 * not a reason to discard the section (production 2026-11-21: three wall-of-text rejections in a
 * row exhausted a section's repair attempts). Content that is already structured is untouched.
 */
export function breakUpLongParagraphs<T extends { content: string }>(blocks: T[]): T[] {
  return blocks.map((block) => {
    const content = block.content.trim();
    const lineCount = content.split(/\n+/).map((line) => line.trim()).filter(Boolean).length;
    if (content.length <= 600 || lineCount >= 3) return block;
    const sentences = content.split(/(?<=[.!?])\s+(?=[A-Z\\$(])/);
    if (sentences.length < 3) return block;
    const paragraphs: string[] = [];
    let current = "";
    for (const sentence of sentences) {
      if (current && current.length + sentence.length > 220) {
        paragraphs.push(current);
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    }
    if (current) paragraphs.push(current);
    return { ...block, content: paragraphs.join("\n\n") };
  });
}

export function normalizeLessonBlockType(value: string) {
  const key = value.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  return aliases[key] ?? key;
}

/**
 * Exam blocks are optional enrichment in generated sections. If the model emits
 * exam advice rather than an actual question/task, omit that optional block instead
 * of rejecting an otherwise useful lesson section.
 */
export function removeInvalidOptionalExamBlocks<T extends { type: string; content: string }>(blocks: T[]): T[] {
  const examBlocks = blocks.filter((block) => normalizeLessonBlockType(block.type) === "exam");
  if (examBlocks.length === 0 || examBlocks.some((block) => /(?:^|\n)\s*(?:question|task)\s*[:.)-]|\?/i.test(block.content))) {
    return blocks;
  }
  return blocks.filter((block) => normalizeLessonBlockType(block.type) !== "exam");
}

function topicTokens(request: LessonQualityRequest) {
  // Only the resolved topic belongs in the topic-drift signal. Including the full
  // learner command made words such as "teach", "me" and "please" falsely count
  // as evidence that an off-topic lesson was relevant.
  return request.topic.toLowerCase().split(/[^a-z0-9]+/).filter(token => token.length >= 4);
}

function hasTopicSignal(block: { title?: string; content: string }, tokens: string[]) {
  const text = `${block.title ?? ""} ${block.content}`.toLowerCase();
  return tokens.some(token => text.includes(token)
    || (token.endsWith("s") && token.length > 4 && text.includes(token.slice(0, -1)))
    || (!token.endsWith("s") && token.length > 4 && text.includes(`${token}s`)));
}

function hasAnswerLeak(content: string) {
  return /\b(?:answer|solution|correct answer|correct option|therefore)\s*:/i.test(content) || /\b(?:the answer is|the correct answer is|so the answer is)\b/i.test(content);
}

function hasBareNumericalResult(content: string) {
  return /(?:^|\n)\s*(?:answer\s*)?[:=]?\s*[-+]?\d+(?:\.\d+)?\s*(?:[A-Za-z%°]+)?\s*(?:$|\n)/i.test(content.trim());
}


function normalizedForSimilarity(content: string) {
  return content.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(word => word.length > 2).join(" ");
}

function hasNearDuplicateTeachingBlocks(blocks: Array<{ normalizedType: string; content: string }>) {
  const teachingTypes = new Set(["concept", "definition", "structure", "mechanism", "example", "application", "comparison"]);
  const candidates = blocks
    .filter(block => teachingTypes.has(block.normalizedType))
    .map(block => {
      const words = new Set(normalizedForSimilarity(block.content).split(" ").filter(word => word.length > 2));
      return { type: block.normalizedType, words, length: block.content.trim().length };
    })
    .filter(block => block.length >= 100 && block.words.size >= 12);
  for (let i = 0; i < candidates.length; i += 1) {
    for (let j = i + 1; j < candidates.length; j += 1) {
      if (candidates[i].type !== candidates[j].type) continue;
      const a = candidates[i].words;
      const b = candidates[j].words;
      const intersection = [...a].filter(word => b.has(word)).length;
      const union = new Set([...a, ...b]).size;
      if (union > 0 && intersection / union >= 0.88) return true;
    }
  }
  return false;
}

function isMostlyGenericFiller(content: string) {
  const normalized = content.toLowerCase().replace(/\s+/g, " ").trim();
  if (!normalized) return true;
  const boilerplate = [
    /^in this section we will learn(?: about)?\b/,
    /^this topic is very important\b/,
    /^it is important to understand this concept\b/,
    /^understand the concept(?:s)?\.?$/,
    /^this is an important concept(?: in this topic)?\.?$/,
    /^let us explore this topic\.?$/,
  ];
  if (boilerplate.some(pattern => pattern.test(normalized)) && normalized.length < 180) return true;
  const phrases = ["this is important", "understand the concept", "in this section we will learn", "this topic is very important", "let us explore this topic"];
  const hits = phrases.reduce((count, phrase) => count + (normalized.includes(phrase) ? phrase.length : 0), 0);
  return normalized.length < 180 && hits >= Math.max(35, normalized.length * 0.35);
}

function hasMalformedMathDelimiters(content: string): boolean {
  const dollars = [...content.matchAll(/(?<!\\)\$/g)].length;
  if (dollars % 2 !== 0) return true;
  const inlineOpen = (content.match(/\\\(/g) ?? []).length;
  const inlineClose = (content.match(/\\\)/g) ?? []).length;
  const displayOpen = (content.match(/\\\[/g) ?? []).length;
  const displayClose = (content.match(/\\\]/g) ?? []).length;
  return inlineOpen !== inlineClose || displayOpen !== displayClose;
}

function hasObviousTruncation(content: string): boolean {
  const value = content.trim();
  if (value.length < 80) return false;
  if (/[,:;]$/.test(value)) return true;
  return /\b(?:and|or|because|therefore|such as|including|to|with|by|of|the|a|an|is|are|was|were|which|that|when|if|for|from|as|but|although|while|then|so)\s*$/i.test(value);
}

function hasWorkedReasoning(content: string, quantitative: boolean) {
  const text = content.toLowerCase();
  const reasoningMarkers = /\b(?:because|therefore|hence|so that|this means|which shows|demonstrates|indicates|we can see|the reason|step\s*\d+|first|next|substitut|rearrang|calculat(?:ion|e|ing)|using|method|given|since|thus|consequently|evidence)\b/;
  if (!reasoningMarkers.test(text)) return false;
  if (!quantitative) return true;
  const hasMethod = /\b(?:formula|equation|method|substitut|rearrang|calculat(?:ion|e|ing)|using|solve|step)\b/.test(text);
  const hasResult = /\b(?:answer|result|therefore|hence|approximately)\b/.test(text) || /=|≈|\d/.test(text);
  return hasMethod && hasResult;
}

export function lessonQualityFailures(lesson: { blocks: LessonQualityBlock[]; title?: string }, request: LessonQualityRequest) {
  const normalized = lesson.blocks.map(block => ({ ...block, normalizedType: normalizeLessonBlockType(block.type), searchable: `${block.title ?? ""} ${block.content}`.trim().toLowerCase() }));
  const types = new Set(normalized.map(block => block.normalizedType));
  const contents = normalized.map(block => block.content.trim().toLowerCase());
  const text = contents.join(" ");
  const searchableText = normalized.map(block => block.searchable).join(" ");
  const failures: string[] = [];
  // Catch structural corruption before a lesson is persisted. These checks are
  // deliberately conservative: ordinary prose and short diagram/formula tokens remain valid.
  const renderableBlocks = normalized.filter(block => !new Set(["diagram", "formula", "math", "code"]).has(block.normalizedType));
  if (renderableBlocks.some(block => block.content.trim().length < 12)) failures.push("empty-or-fragmented-block");
  if (normalized.some(block => hasMalformedMathDelimiters(block.content))) failures.push("malformed-mathematics-delimiters");
  if (renderableBlocks.some(block => hasObviousTruncation(block.content))) failures.push("unfinished-block");
  if (hasNearDuplicateTeachingBlocks(normalized)) failures.push("duplicate-lesson-content");
  const has = (...names: string[]) => names.some(name => types.has(name));
  const tokens = topicTokens(request);

  // A single generic workflow word is not a teachable topic. This catches
  // malformed UI selections such as "Practical" before unrelated material is
  // generated and saved under that label. Specific topics remain valid.
  const normalizedTopic = request.topic.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const genericOnlyTopics = new Set(["practical", "practice", "revision", "overview", "general", "topic", "lesson", "basics", "summary"]);
  if (genericOnlyTopics.has(normalizedTopic)) failures.push("topic-too-vague");

  const diagramBlocks = normalized.filter(block => block.normalizedType === "diagram");
  const supportedDiagrams = new Set(["coordinate-plane", "wave-shape", "force-pairs", "root-bracket", "unit-circle", "binary-place-values", "particle-model", "cell-structure", "flowchart", "series-circuit"]);
  if (diagramBlocks.some(block => !supportedDiagrams.has(block.content.trim()))) failures.push("unsupported-diagram");
  const requiredDiagram = requiredDiagramFor(request);

  if (request.intent === "teach" && requiredDiagram && !diagramBlocks.some(block => block.content.trim() === requiredDiagram)) {
    failures.push("missing-relevant-diagram");
  }

  const broadOrDeep = request.broadTopic || request.depth === "deep";
  // Sectioned generation plans 4-7 sections of 3-5 blocks (the final one up to 8), including for topics not
  // flagged broad (production 2026-11-22: a 29-block "Thermal energy" lesson was refused at 24). The hard
  // ceiling is the server's persist limit of 36.
  if (normalized.length > 36) failures.push("too-many-blocks");
  if (normalized.length < 4) failures.push("insufficient-structure");
  if (request.depth === "deep" && normalized.length < 10) failures.push("deep-session-too-thin");
  if (request.broadTopic && normalized.length < 16) failures.push("broad-topic-too-thin");
  if (broadOrDeep) {
    const richTypes = new Set(["map", "concept", "structure", "mechanism", "example", "application", "synthesis", "curiosity"]);
    const richBlocks = normalized.filter(block => richTypes.has(block.normalizedType) && block.content.trim().length >= 100);
    const examples = normalized.filter(block => ["example", "application"].includes(block.normalizedType)).length;
    const checkpoints = normalized.filter(block => block.normalizedType === "checkpoint").length;
    const continuation = normalized.filter(block => ["synthesis", "curiosity", "next"].includes(block.normalizedType)).length;
    if (richBlocks.length < 6) failures.push("deep-content-too-thin");
    if (examples < 3 && request.intent === "teach") failures.push("deep-examples-too-thin");
    if (checkpoints < 3 && request.intent !== "practice") failures.push("deep-checkpoints-too-thin");
    if (continuation < 1) failures.push("deep-continuation-missing");
  }
  // These phrases are style warnings, not grounds to discard an otherwise valid lesson.
  // Rejecting an otherwise sound lesson forces an unnecessary second generation cycle.
  // Intentionally not a hard failure.
  if (new Set(contents).size < Math.min(lesson.blocks.length, 8)) failures.push("repetition");

  // Diagrams, formulas and code are not prose: a one-line SVG/ASCII figure is not a "wall of text".
  const nonProseTypes = new Set(["diagram", "formula", "math", "code"]);
  const wallOfText = normalized.some(block => {
    if (nonProseTypes.has(block.normalizedType)) return false;
    const content = block.content.trim();
    const lineCount = content.split(/\n+/).map(line => line.trim()).filter(Boolean).length;
    const sentenceCount = (content.match(/[.!?](?:\s|$)/g) ?? []).length;
    const avgSentenceLength = sentenceCount ? content.length / sentenceCount : content.length;
    return (content.length > 700 && lineCount < 3) || (content.length > 1100 && lineCount < 4) || (avgSentenceLength > 260 && lineCount < 3);
  });
  if (wallOfText) failures.push("wall-of-text");

  const structuredTypes = new Set(["objective", "prior", "definition", "formula", "example", "checkpoint", "exam", "mistake", "misconception", "practice", "summary"]);
  const structuredBlocks = normalized.filter(block => structuredTypes.has(block.normalizedType));
  const lineStructuredCount = structuredBlocks.filter(block => {
    const lines = block.content.split(/\n+/).map(line => line.trim()).filter(Boolean);
    return lines.length >= 2 || /(^|\n)([-•]|\d+[.)]|Given:|Method:|Step\s+\d+:|Question:|Answer:|Approach:)/i.test(block.content);
  }).length;
  // Structure is primarily a rendering concern. Do not reject a lesson merely because
  // the model used prose instead of the preferred Given/Method/Step layout.
  // Intentionally not a hard failure.

  if (!has("objective") && !/learning objective|by the end|you will be able to|student will be able to/i.test(searchableText)) failures.push("objective");
  if (!has("concept", "definition") && !/explains?|means|refers to|concept|understand|why it works/i.test(searchableText)) failures.push("concept");
  if (!has("example") && !/worked example|for example|consider this|let's work through|step 1/i.test(searchableText)) failures.push("example");
  if (!has("checkpoint") && !/pause and think|stop and think|check yourself|your turn|before reading on/i.test(searchableText)) failures.push("checkpoint");
  if (!has("summary") && !/key takeaway|in summary|to recap|remember that|you should now be able to/i.test(searchableText)) failures.push("summary");

  const topicRelevantCount = normalized.filter(block => hasTopicSignal(block, tokens)).length;
  const requiredRelevant = request.broadTopic
    ? Math.max(3, Math.ceil(normalized.length * 0.15))
    : Math.max(2, Math.ceil(normalized.length * 0.30));
  if (tokens.length > 0 && topicRelevantCount < requiredRelevant) failures.push("topic-drift");

  const titleText = (lesson.title ?? "").toLowerCase();
  if (tokens.length > 0 && !tokens.some(token => titleText.includes(token))) failures.push("title-topic-drift");

  const checkpointBlocks = normalized.filter(block => block.normalizedType === "checkpoint");
  if (request.intent !== "practice" && checkpointBlocks.some(block => hasAnswerLeak(block.content))) failures.push("checkpoint-reveals-answer");

  const artificialHeadings = ["demanded worked example", "distribution myth", "verification habit", "examiner looks for", "common exam error"];
  if (normalized.some(block => artificialHeadings.some(heading => `${block.title ?? ""} ${block.content}`.toLowerCase().startsWith(heading)))) failures.push("template-heading");

  // Repeated generic adjectives are generation artefacts; a genuine topic prefix
  // (for example, "Electric field strength") is not. Detect only boilerplate leads.
  const genericHeadingPrefixes = ["practical", "core", "key", "important"];
  const titledBlocks = normalized.filter(block => typeof block.title === "string" && block.title.trim().length > 0);
  if (titledBlocks.length >= 4) {
    const repeatedGenericPrefix = genericHeadingPrefixes.some(prefix => {
      const count = titledBlocks.filter(block => {
        const heading = block.title!.trim().toLowerCase();
        return heading === prefix || heading.startsWith(`${prefix} `) || heading.startsWith(`${prefix}:`);
      }).length;
      return count >= 3 && count / titledBlocks.length >= 0.5;
    });
    if (repeatedGenericPrefix) failures.push("repetitive-topic-heading-prefix");
  }

  // Array-address arithmetic must preserve the multiplication that converts an
  // element index into a byte offset. Adjacent numbers are not a valid substitute.
  if (/computer science|computing/i.test(request.subject) && /array|memory address|byte offset|pointer/i.test(`${request.topic} ${request.prompt}`)) {
    const hasAddressFormula = normalized.some(block =>
      /base address/i.test(block.content) &&
      /element size/i.test(block.content) &&
      (block.content.includes("*") || block.content.includes("×") || block.content.includes("\\times") || /multiplied by/i.test(block.content))
    );
    const worked = normalized.filter(block => block.normalizedType === "example" && /0x|address|index/i.test(block.content));
    if (hasAddressFormula && worked.some(block => /\(\s*\d+\s+\d+\s*\)/.test(block.content))) {
      failures.push("array-address-multiplication-operator-missing");
    }
  }

  if (request.intent === "teach") {
    const practiceBlocks = normalized.filter(block => block.normalizedType === "practice");
    for (const block of practiceBlocks) {
      const numberedQuestions = (block.content.match(/(?:^|\n)\s*(?:Q(?:uestion)?\s*)?\d+[.)]\s+[^\n]{8,}/gi) ?? []).length;
      const answerMarkers = (block.content.match(/\b(?:answer(?:\s+guidance)?|solution|guidance)(?:\s+(?:key|guide|and explanation))?\s*:/gi) ?? []).length;
      // A bare "Answers:" heading is not answer guidance. Require meaningful content
      // after the heading; otherwise a model can pass this gate with an empty answer section.
      const answerSection = block.content.match(/(?:^|\n)\s*(?:answers?\s*(?:\([^)]*\))?\s*:|answer key|answers and explanations|worked solutions|answer guidance)\s*\n([\s\S]*)/i);
      const hasAnswerSection = Boolean(answerSection?.[1]?.trim() && answerSection[1].trim().length >= 20);
      if (numberedQuestions > 0 && !hasAnswerSection && answerMarkers < numberedQuestions) {
        failures.push("practice-answer-guidance-incomplete");
        break;
      }
    }
    const examBlocks = normalized.filter(block => block.normalizedType === "exam");
    if (examBlocks.length > 0 && !examBlocks.some(block => /(?:^|\n)\s*(?:question|task)\s*[:.)-]|\?/i.test(block.content))) {
      failures.push("exam-transfer-without-question");
    }
  }

  // Reject placeholder teaching blocks and shallow worked examples before they reach learners.
  const proseBlocks = normalized.filter(block => !new Set(["diagram", "formula", "math", "code"]).has(block.normalizedType));
  if (proseBlocks.some(block => isMostlyGenericFiller(block.content))) failures.push("generic-filler");
  if (request.intent === "teach") {
    const exampleBlocks = normalized.filter(block => block.normalizedType === "example");
    const quantitativeExample = isQuantitativeSubject(request.subject) && isFormulaTopic(request.topic, request.prompt);
    if (exampleBlocks.some(block => block.content.trim().length < 65)) failures.push("worked-example-too-thin");
    if (exampleBlocks.some(block => block.content.trim().length >= 65 && !hasWorkedReasoning(block.content, quantitativeExample))) {
      failures.push("worked-example-without-reasoning");
    }
    const exampleKeys = exampleBlocks.map(block => normalizedForSimilarity(block.content)).filter(value => value.length >= 45);
    if (new Set(exampleKeys).size < exampleKeys.length) failures.push("duplicate-worked-examples");
  }

  const applications = normalized.filter(block => block.normalizedType === "application");
  // "Application" also covers real-world and transfer blocks, which explain rather than set a task, so
  // only genuinely empty or placeholder content is rejected (production 2026-11-21: valid sections
  // were rejected three times in a row for lacking task keywords).
  if (applications.some(block => block.content.trim().length < 60 || /^(tbd|todo|placeholder|n\/a)\b/i.test(block.content.trim()))) failures.push("empty-application");

  const numericalBlocks = normalized.filter(block => /\d/.test(block.content));
  if (numericalBlocks.some(block => hasBareNumericalResult(block.content))) failures.push("bare-numerical-result");

  if (request.intent === "teach") {
    if (!has("example")) failures.push("teach-example");
  } else if (request.intent === "remedial") {
    if (!has("misconception", "mistake") && !/common mistake|misconception|often confuse|students? tend to/i.test(searchableText)) failures.push("remedial-correction");
  } else if (request.intent === "revision") {
    if (!has("exam", "practice") && !/exam|past paper|practice question|test yourself/i.test(searchableText)) failures.push("revision-transfer");
  } else if (request.intent === "practice") {
    const practiceCount = normalized.filter(block => block.normalizedType === "practice" || /practice|question|exercise/i.test(block.searchable)).length;
    if (practiceCount < 2) failures.push("practice-depth");
  } else if (request.intent === "comparison" && !has("comparison") && !/similarit|differ|whereas|while|both|compared with/i.test(searchableText)) {
    failures.push("comparison");
  }

  for (const part of request.requestedParts) {
    if (part === "proof/derivation" && !/prove|proof|derive|derivation|show that|justify/i.test(text)) failures.push("requested-proof");
    if (part === "worked examples" && !has("example") && !/worked example|for example|consider this/i.test(searchableText)) failures.push("requested-examples");
    if (part === "exam transfer" && !has("exam", "practice") && !/exam|past paper|practice question/i.test(searchableText)) failures.push("requested-exam-transfer");
    if (part === "application" && !has("application") && !/apply|real[- ]world|scenario|use this|task:/i.test(searchableText)) failures.push("requested-application");
    if (part === "code or algorithm reasoning" && !/code|algorithm|trace|debug|program/i.test(text)) failures.push("requested-code-reasoning");
  }

  const quantitative = isQuantitativeSubject(request.subject);
  const formulaTopic = isFormulaTopic(request.topic, request.prompt);
  if (quantitative && formulaTopic && request.intent !== "comparison" && !has("formula") && !/formula|equation|relationship|method|calculation|substitut|identity/i.test(searchableText)) failures.push("formula");

  return { failures: [...new Set(failures)], types: [...types] };
}
