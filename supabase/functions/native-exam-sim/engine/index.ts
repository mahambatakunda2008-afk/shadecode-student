/**
 * src/lib/exam/engine/index.ts
 *
 * Deterministic question engine. Builds a complete, correctly marked practice
 * paper from parametrised generators: no network, no model, no timeout.
 *
 * Papers carry a seed, so the same seed rebuilds the identical paper
 * (battles, server-side re-marking, bug reports).
 */

import { chemistryGenerators } from "./generators/chemistry.ts";
import { computingGenerators } from "./generators/computing.ts";
import { mathsGenerators } from "./generators/maths.ts";
import { mathsJuniorGenerators } from "./generators/mathsJunior.ts";
import { physicsGenerators } from "./generators/physics.ts";
import { type NumericSpec } from "./numeric.ts";
import type { EngineLevel, EngineSubject, QuestionGenerator } from "./types.ts";

type ExamQuestion = { id:string; type:"multiple_choice"|"short_answer"|"structured"|"essay"; question:string; options?:string[]; correctOptionIndex?:number; marks:number; topic:string; difficulty:"easy"|"medium"|"hard"; modelAnswer?:string; markingCriteria?:string; numeric?:NumericSpec; };
type GeneratedExam = { subject:string; title:string; questions:ExamQuestion[]; totalMarks:number; durationMinutes:number; difficulty:string; topics:string[]; };
function tokenize(value:string):string[]{return value.normalize("NFKD").toLowerCase().replace(/[\\u0300-\\u036f]/g,"").match(/[a-z0-9]+/g)??[];}
function freshSeed():number{return(Date.now()^Math.floor(Math.random()*0xffffffff))>>>0;}
function createRng(seed:number){let state=(Math.floor(seed)>>>0)||0x9e3779b9;const next=()=>{state=(state+0x6d2b79f5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};const int=(min:number,max:number)=>min+Math.floor(next()*(max-min+1));const pick=<T,>(items:readonly T[]):T=>items[int(0,items.length-1)];const shuffle=<T,>(items:readonly T[]):T[]=>{const copy=[...items];for(let i=copy.length-1;i>0;i--){const j=int(0,i);[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;};return{next,int,pick,shuffle};}

export const ALL_GENERATORS: QuestionGenerator[] = [...mathsGenerators, ...mathsJuniorGenerators, ...physicsGenerators, ...chemistryGenerators, ...computingGenerators];

const GENERIC_TOPIC_WORDS = new Set(["core", "concept", "general", "mixed", "all", "revision", "practice", "paper", "exam", "topic", "full", "past", "stated", "overview", "everything", "random", "quick", "test"]);

export function engineSubjectFor(subject: string): EngineSubject | null {
  const text = subject.toLowerCase();
  if (text.includes("further")) return null; // Further Mathematics is a different syllabus.
  if (/physic/.test(text)) return "Physics";
  if (/chem/.test(text)) return "Chemistry";
  if (/math/.test(text)) return "Mathematics";
  if (/comput|\bcs\b|\bict\b/.test(text)) return "Computer Science";
  return null;
}

/** The exam setup encodes the learner's stage in `difficulty`: O-Level = easy, A-Level = medium, University = hard. */
export function levelForDifficulty(difficulty?: string): EngineLevel | null {
  if (difficulty === "easy") return "olevel";
  if (difficulty === "medium" || difficulty === "hard") return "alevel";
  return null;
}

/**
 * Generators for a subject and topic. When a stage is known, a broad request only gets content suited to it
 * (a Form 2 student never receives calculus). An explicitly requested topic is still honoured even if only
 * other-stage generators cover it. Callers that pass no stage, such as re-marking, see everything.
 */
export function matchGenerators(subject: string, topic: string, difficulty?: string): QuestionGenerator[] {
  const engineSubject = engineSubjectFor(subject);
  if (!engineSubject) return [];
  const pool = ALL_GENERATORS.filter((generator) => generator.subject === engineSubject);
  const stage = levelForDifficulty(difficulty);
  const fitsStage = (generator: QuestionGenerator) => !stage || !generator.level || generator.level === stage;

  const topicTokens = tokenize(topic);
  if (!topicTokens.length || topicTokens.every((token) => GENERIC_TOPIC_WORDS.has(token))) {
    const atStage = pool.filter(fitsStage);
    return atStage.length ? atStage : pool;
  }

  const topical = pool.filter((generator) => {
    const vocabulary = new Set([...generator.keywords, ...generator.topic.split(/\s+/)].flatMap((word) => tokenize(word)));
    return topicTokens.some((token) => vocabulary.has(token));
  });
  const atStage = topical.filter(fitsStage);
  return atStage.length ? atStage : topical;
}

/** Display form of the answer, honouring the rounding the question asked for. */
export function formatAnswer(spec: NumericSpec): string {
  const step = 10 ** Math.round(Math.log10(Math.max(spec.tolerance, 1e-9) * 2));
  const rounded = Math.round(spec.exact / step) * step;
  const decimals = Math.max(0, -Math.round(Math.log10(step)));
  return `${rounded.toFixed(decimals)}${spec.unit ? ` ${spec.unit.replace(/\^-?\d+/g, (power) => power.replace("^", "").replace(/-?\d/g, (c) => ({ "-": "⁻", "1": "¹", "2": "²", "3": "³" } as Record<string, string>)[c] ?? c))}` : ""}`;
}

export interface EngineExamOptions {
  subject: string;
  topic: string;
  difficulty: string;
  count: number;
  seed?: number;
  /** Per-generator weights learned from the learner's history; unlisted generators weigh 1. */
  weights?: Record<string, number>;
}

export interface EngineExam extends GeneratedExam {
  seed: number;
}

/** One fully-formed engine question (answer, working and diagnosed mistakes) from a generator and a seed. */
export function buildQuestion(generator: QuestionGenerator, seed: number, id: string, level: ExamQuestion["difficulty"] = "medium"): { question: ExamQuestion; text: string } {
  const built = generator.build(createRng(seed));
  const answer = formatAnswer(built.numeric);
  return {
    text: built.question,
    question: {
      id,
      type: "short_answer",
      question: built.question,
      marks: built.marks,
      topic: generator.topic,
      difficulty: level,
      modelAnswer: `${answer}\n${built.working.join("\n")}`,
      markingCriteria: `Award full marks for ${answer} (any correct rounding is accepted).`,
      numeric: { ...built.numeric, generator: generator.id, mistakes: mistakesFor(generator.id, built.params, built.numeric.exact, built.numeric.tolerance) },
    },
  };
}

export function generatorById(subject: string, topic: string, generatorId: string): QuestionGenerator | null {
  return matchGenerators(subject, topic).find((generator) => generator.id === generatorId) ?? null;
}

/** Orders generators by weighted sampling without replacement: heavier generators tend to come first. */
export function weightedOrder(generators: QuestionGenerator[], weights: Record<string, number>, rng: ReturnType<typeof createRng>): QuestionGenerator[] {
  const pool = [...generators];
  const ordered: QuestionGenerator[] = [];
  while (pool.length) {
    const total = pool.reduce((sum, generator) => sum + Math.max(0.05, weights[generator.id] ?? 1), 0);
    let target = rng.next() * total;
    let index = 0;
    for (; index < pool.length - 1; index++) {
      target -= Math.max(0.05, weights[pool[index].id] ?? 1);
      if (target <= 0) break;
    }
    ordered.push(pool.splice(index, 1)[0]);
  }
  return ordered;
}

export function buildEngineExam({ subject, topic, difficulty, count, seed = freshSeed(), weights }: EngineExamOptions): EngineExam | null {
  const matched = matchGenerators(subject, topic, difficulty);
  if (!matched.length) return null;

  const level: ExamQuestion["difficulty"] = difficulty === "hard" ? "hard" : difficulty === "easy" ? "easy" : "medium";
  const total = Math.max(1, Math.min(Math.round(Number(count) || 10), 20));
  const order = weights ? weightedOrder(matched, weights, createRng(seed)) : createRng(seed).shuffle(matched);
  const seen = new Set<string>();
  const questions: ExamQuestion[] = [];

  for (let index = 0; index < total; index++) {
    const generator = order[index % order.length];
    let built = buildQuestion(generator, seed + index * 7919, `fallback_eng_${seed}_${index + 1}`, level);
    for (let retry = 1; seen.has(built.text) && retry <= 8; retry++) built = buildQuestion(generator, seed + index * 7919 + retry * 104729, `fallback_eng_${seed}_${index + 1}`, level);
    seen.add(built.text);
    questions.push(built.question);
  }

  const totalMarks = questions.reduce((sum, question) => sum + question.marks, 0);
  const topics = [...new Set(questions.map((question) => question.topic))];
  return {
    subject,
    title: `${subject}${topic.trim() ? ` · ${topic.trim()}` : ""} Practice Paper`,
    questions,
    totalMarks,
    durationMinutes: Math.max(5, Math.round(totalMarks * 2.5)),
    difficulty: level,
    topics,
    seed,
  };
}
