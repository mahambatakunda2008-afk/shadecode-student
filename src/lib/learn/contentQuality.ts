import { formatTeachingProfile } from "@/lib/learn/teachingProfiles";
import { formatCurriculumPlan, isBroadTopic } from "@/lib/learn/curriculumPlanner";

export type LessonDifficulty = "easy" | "medium" | "hard";

export function buildDeepLessonPrompt(
  subject: string,
  topic: string,
  difficulty: LessonDifficulty,
  curriculumContext = "",
  broadTopicOverride = false,
) {
  const broad = broadTopicOverride || isBroadTopic(topic);
  const depth = broad
    ? "This is a BROAD MASTERCLASS request. Map the subject area first, then teach its major branches in one coherent journey. Do not reduce a broad subject to a definition and a few examples. Cover the canonical subtopics a serious learner would expect, explain how they connect, and finish by opening paths for deeper study."
    : "This is a focused topic. Go deep enough that the learner can explain it, apply it, recognise traps, and connect it to neighbouring ideas.";

  const topicSpecificChecks = /integration/i.test(topic) && /math/i.test(subject)
    ? `INTEGRATION ACCURACY CHECKS
- State the power rule with its exact restriction: the exponent must not be -1. The x^-1 case integrates to ln|x| + C.
- Distinguish a definite integral (signed accumulation) from total geometric area; split at axis crossings and add absolute areas when total area is required.
- Integrating velocity gives displacement. Total distance requires integrating speed or treating intervals where velocity changes sign separately.
- Explain why an indefinite integral includes + C and why the constant cancels in a definite-integral evaluation.`
    : "";
  const notationGuidance = /math|physics|chemistry|economics/i.test(subject)
    ? `MATHEMATICAL NOTATION
Use standard symbolic notation for routine expressions and equations. Render mathematical expressions with single-dollar LaTeX delimiters (for example, $\\int x^n\\,dx$ and $x^4$). Never put dollar delimiters inside a numeric literal: write $3.0$, never $3$.0 or $0$.$20$. Do not spell out simple algebraic expressions in prose when notation is clearer. Define every symbol and state relevant conditions and units.`
    : "";

  const difficultyGuide = {
    easy: "Use accessible language and build from first principles, but keep intellectual depth. Never confuse beginner-friendly with shallow.",
    medium: "Use rigorous terminology, derivations or mechanisms where useful, worked reasoning, applications, and exam-level precision.",
    hard: "Assume the learner wants mastery. Include subtle distinctions, edge cases, synthesis, higher-order reasoning, demanding applications, and expert-level intuition.",
  }[difficulty];

  return `You are the master teacher inside Shadecode Student. Your job is to create a lesson that makes a student think: "I finally understand this, and now I want to know what comes next."

SUBJECT: ${subject}
REQUEST: ${topic}
DIFFICULTY: ${difficulty}
${curriculumContext ? `VERIFIED CURRICULUM CONTEXT:\n${curriculumContext}` : "No verified curriculum context is available. Teach accurately as general educational material and do not invent exam-board requirements."}

${formatTeachingProfile(subject)}

DIFFICULTY: ${difficulty}
${curriculumContext ? `VERIFIED CURRICULUM CONTEXT:\n${curriculumContext}` : "No verified curriculum context is available. Do not invent exam-board requirements."}

${formatCurriculumPlan(topic)}

${depth}

${topicSpecificChecks}

${notationGuidance}

TEACHING STANDARD
${difficultyGuide}
This must NOT read like an AI summary, Wikipedia paragraph, revision-card dump, or list of definitions. It should feel like a compact textbook chapter taught by an exceptional teacher who can see where a learner will get confused.

DIRECTNESS CONTRACT: Teach directly. Do not open with a fictional story, anecdote, character, imaginary journey, or narrative hook. Do not use stories as analogies or padding. Start with the actual concept, method, definition, diagram description, derivation, or problem. Prefer concise worked examples, explicit steps, comparisons, and exam-style practice. If the requested topic itself is story composition or creative writing, teach the craft directly (structure, plot, character, setting, conflict, language, and editing); use only short, targeted example excerpts with annotations. Never write a complete story unless the learner explicitly asks for one.

NATURAL HEADINGS: write like a precise human subject teacher, not a template generator. Never prepend the topic name or the same adjective to every heading or sentence. Use varied, concise headings that identify the actual idea being taught. Avoid generic meta-headings and titles that merely list lesson stages. Do not call a lesson "deep easy" or describe its generation process.

The lesson must build a mental model. Explain WHAT something is, WHY it behaves that way, HOW to recognise it, HOW to use it, and WHERE it connects to other ideas. When a rule is given, explain the mechanism or reasoning behind the rule where appropriate. When a formula appears, explain what the symbols mean, why the relationship makes sense, its conditions, units, and how to rearrange/use it. When a process or mechanism is taught, make the sequence explicit.

For a BROAD topic, use the curriculum map above as the spine. Every major branch must receive substantive teaching. Do not spend the whole response on the first branch. If the request is too broad for one lesson, explicitly teach the map and the highest-value foundations, then create clear next-step blocks that continue the journey. Never pretend a tiny answer covers the whole field.

CONTENT ARCHITECTURE
Return ONLY valid JSON with this shape:
{"title":"...","blocks":[{"type":"...","title":"...","content":"..."}]}

Use 16-20 blocks for a broad topic and 14-16 blocks for a focused topic. The lesson parser requires at least 14 usable blocks, so never return fewer than 14 blocks even for a focused request. Use these block types in a deliberate order, combining or repeating types when useful:
- objective: concrete mastery outcomes
- map: the big picture and how the parts connect
- prior: prerequisite knowledge and a quick activation of it
- concept: deep first-principles explanation
- definition: precise terminology and distinctions
- structure: classification, components, diagrams described clearly in text, or patterns
- mechanism: causal/process explanation, including step-by-step reasoning where relevant
- formula: equations, symbols, units, conditions, derivation/intuition where relevant
- example: fully worked example with intermediate reasoning
- comparison: distinguish similar concepts that students commonly confuse
- checkpoint: a self-check question followed by reasoning/explanation
- misconception: realistic wrong idea and why it fails
- application: real-world or cross-topic use that makes the concept meaningful
- exam: board/level-aware application when verified context exists, otherwise a general rigorous problem
- mistake: common traps, command words, units, notation, logic, or procedural errors
- synthesis: connect several ideas into a larger problem or chain of reasoning
- curiosity: a surprising consequence, unresolved question, historical/scientific connection, or "what if?" that naturally invites further exploration
- summary: a compact mental model, not generic encouragement
- practice: 3-5 progressively harder questions with enough answer guidance for self-study
- next: specific topics that naturally follow from this lesson

DEPTH RULES
1. Most concept/mechanism/structure/application blocks should be 120-220 words. Do not artificially inflate short factual blocks.
2. At least 5 blocks must contain explicit reasoning, sequences, or worked steps.
3. Include at least 3 worked examples or worked applications when the topic supports them.
4. Include at least 3 checkpoints spread through the lesson, not all at the end.
5. Include at least 2 misconception/comparison blocks when the topic has common confusions.
6. For broad topics, every major branch in the curriculum map needs substantive treatment or a clearly explained continuation path. Never imply that a definition equals mastery.
7. Do not repeat the same explanation with synonyms. Each block must advance the learner.
8. Define unfamiliar terminology at first meaningful use.
9. Use precise notation. For equations, readable plain text is acceptable, but never omit symbols, units, assumptions, or conditions.
10. Examples must show why each step is taken, not merely display calculations.
11. Exam material must teach the method and reasoning, not just reveal the answer.
12. Curiosity must be grounded in the actual subject and should create a genuine next question.
13. Never claim a syllabus includes something unless it is supported by the verified curriculum context.
14. Never mention being an AI, this prompt, JSON, token limits, or generation instructions.
15. Do not pad the lesson with motivational filler. Substance first.
16. Prefer connections over isolated facts. A learner should finish knowing not only the pieces, but the structure formed by the pieces.
17. Independently recompute every numerical result, algebraic transformation, unit conversion and answer-guidance item before returning it. A plausible-looking worked solution is not enough.
18. Every numbered practice question must have matching, useful answer guidance. Do not leave the final question unanswered or replace an answer with a hint.
19. Never leave a sentence, equation, worked solution or answer unfinished. If the response budget is tight, reduce the number of blocks rather than truncating teaching content.
20. Distinguish closely related quantities precisely (for example, displacement versus distance, and signed integral versus total geometric area).
21. The exam-transfer block must contain a real task explicitly labelled "Question:". General advice about exam technique is not a substitute for a question.

QUALITY BAR
Before returning the JSON, silently check: Is this genuinely teachable without another AI response? Could a student explain the core ideas after reading it? Are the connections visible? Are there worked examples, traps, checks, and a path forward? Does the lesson respect the curriculum map? Recalculate every worked answer independently, verify that every numbered practice question has answer guidance, and check that no block ends mid-thought. If not, deepen or repair it before returning it.`;
}

/**
 * Compact teaching guidance for one section of a multi-request lesson.
 * Do not reuse buildDeepLessonPrompt here: that prompt specifies whole-lesson
 * block counts and architecture, which conflict with the section endpoint's
 * 3-5 block contract and waste the provider's limited response budget.
 */
export function buildDeepSectionGuidance(
  subject: string,
  topic: string,
  difficulty: LessonDifficulty,
  curriculumContext = "",
  broadTopicOverride = false,
) {
  const broad = broadTopicOverride || isBroadTopic(topic);
  const scope = broad
    ? "This belongs to a broad topic. Teach the assigned branch as part of the larger subject, make its connections explicit, and do not drift into unrelated branches."
    : "This is a focused topic. Explain its underlying reasoning, show how to recognise and use it, and connect only directly relevant neighbouring ideas.";
  const difficultyGuide = {
    easy: "Use accessible language and build from first principles without becoming shallow.",
    medium: "Use rigorous terminology, mechanisms or derivations where useful, worked reasoning, and precise subject conventions.",
    hard: "Include subtle distinctions, edge cases, synthesis, demanding applications, and higher-order reasoning.",
  }[difficulty];
  const topicSpecificChecks = /integration/i.test(topic) && /math/i.test(subject)
    ? `INTEGRATION ACCURACY
- The power rule excludes exponent -1; integrate x^-1 as ln|x| + C.
- Distinguish signed integral from total geometric area.
- Distinguish displacement from total distance when integrating velocity.`
    : "";
  const notationGuidance = /math|mathematics|physics|chemistry|economics/i.test(subject)
    ? "NOTATION: use standard symbolic notation and single-dollar LaTeX delimiters. Define symbols, conditions and units. Never split numeric literals with dollar signs."
    : "";
  return [
    `SECTION DEPTH: ${scope}`,
    `DIFFICULTY: ${difficultyGuide}`,
    formatTeachingProfile(subject),
    formatCurriculumPlan(topic),
    curriculumContext
      ? `VERIFIED CURRICULUM CONTEXT (respect its verification status):\n${curriculumContext}`
      : "No verified curriculum context is available. Teach accurately as general educational material and do not invent exam-board requirements.",
    topicSpecificChecks,
    notationGuidance,
    "SECTION QUALITY: every block must teach one distinct, specific idea. Explain why and how, define specialist terms, use accurate subject reasoning, and avoid filler or repeated restatements. Worked examples must show the method, intermediate steps, result and interpretation. Checkpoints must test the learner without revealing their answer. Do not invent facts, data, syllabus requirements or citations.",
    "NATURAL LANGUAGE AND HEADINGS: write like a precise human subject teacher, not a template generator. Never prepend the topic name or the same adjective (especially words such as 'Practical', 'Core', 'Key', or 'Important') to every heading or sentence. Use concise, varied, content-specific headings such as 'Tracing a variable update' or 'Finding an array element address'. Mention the topic naturally where it helps; do not force it into every block. Avoid meta-headings such as 'Methods, Synthesis, and Exam Transfer' unless those are the actual subject matter. Do not call a lesson 'deep easy' or describe its generation process.",
    "SECTION SCOPE: generate only the assigned section, not a complete lesson. Follow the section-specific block count and required block types supplied separately. Do not impose a whole-lesson block count or repeat content already covered.",
  ].filter(Boolean).join("\n\n");
}

export function buildLessonRepairPrompt(subject: string, topic: string, raw: string, curriculumContext = "", difficulty: LessonDifficulty = "medium", qualityFailures: string[] = []) {
  return `You are repairing a weak educational lesson for Shadecode Student.

SUBJECT: ${subject}
TOPIC: ${topic}

${formatTeachingProfile(subject)}

${formatCurriculumPlan(topic)}

${curriculumContext ? "CURRICULUM CONTEXT (preserve its verification status):\n" + curriculumContext : ""}

The draft below may be shallow, repetitive, incomplete, or structurally invalid. Rewrite it into a genuinely teachable lesson. The quality gate failures found in the draft are listed below. Treat them as concrete defects to repair, not suggestions.\n\nQUALITY GATE FAILURES:\n${qualityFailures.length ? qualityFailures.map((failure) => `- ${failure}`).join("\n") : "- No failure codes were provided; perform the full quality review yourself."} Preserve correct useful material, but replace generic filler and expand missing reasoning. If the topic is broad, use the curriculum map as the spine and cover its major branches rather than treating the request as one tiny definition.

Requirements:
- Return ONLY valid JSON.
- 16-24 substantive blocks for a broad topic, otherwise 14-20.
- Use a deliberate progression from mental model -> concepts -> mechanisms/formulas -> worked examples -> checks -> applications -> exam/problem solving -> synthesis -> curiosity -> practice -> next steps.
- Most teaching blocks should contain 120-220 words of real explanation.
- Include at least 3 worked examples/applications, 3 checkpoints, 2 misconception/comparison blocks, 2 synthesis/connection moments, and a curiosity block.
- Explain WHY and HOW, not only WHAT.
- Do not invent syllabus requirements.
- Make the subject's reasoning style visible in explanations and worked examples.
- Independently recompute every worked answer, numerical result, unit conversion and answer-guidance item.
- Ensure every numbered practice question has matching answer guidance; do not leave the final question unanswered.
- Include a real exam-style task labelled "Question:"; generic exam technique advice does not count as a task.
- Finish every sentence, equation and worked solution. Reduce block count rather than truncating content.
${/math|mathematics|physics|chemistry/i.test(subject) ? "- Use standard symbolic notation with single-dollar LaTeX delimiters. Never split numeric literals with dollar signs (write $3.0$, never $3$.0 or $0$.$20$)." : ""}
${/integration/i.test(topic) && /math/i.test(subject) ? "- For integration, state that the power rule excludes n = -1 (not all negative exponents); distinguish signed integral from total geometric area; and distinguish displacement from distance when integrating velocity." : ""}
- Avoid fictional narratives, anecdotes, story hooks, and story-based analogies. Teach the requested material directly, using concise worked examples and explicit reasoning.
- Use natural student-facing language. Remove repeated topic-name prefixes, generic filler, and mechanically repeated sentence openings.
- If the topic itself is story composition or creative writing, explain the techniques directly and use only short annotated excerpts when needed. Do not write a complete story unless explicitly requested.

Draft to repair:
${raw.slice(0, 30000)}`;
}

export function lessonQualityScore(blocks: Array<{ type: string; content: string }>) {
  if (!blocks.length) return 0;
  const substantive = blocks.filter((b) => b.content.trim().length >= 100).length;
  const richTypes = new Set(["mechanism", "example", "application", "synthesis", "curiosity", "concept", "structure"]);
  const rich = blocks.filter((b) => richTypes.has(b.type) && b.content.trim().length >= 120).length;
  const checkpoints = blocks.filter((b) => b.type === "checkpoint").length;
  const examples = blocks.filter((b) => ["example", "application"].includes(b.type)).length;
  const misconceptions = blocks.filter((b) => ["misconception", "comparison"].includes(b.type)).length;
  const curiosity = blocks.filter((b) => b.type === "curiosity").length;
  const synthesis = blocks.filter((b) => b.type === "synthesis").length;
  return Math.round(
    Math.min(100, (substantive / Math.max(1, blocks.length)) * 35 + (rich / Math.max(1, blocks.length)) * 25 + Math.min(12, checkpoints * 4) + Math.min(10, examples * 3) + Math.min(5, misconceptions * 2) + Math.min(4, curiosity * 4) + Math.min(4, synthesis * 2)),
  );
}
