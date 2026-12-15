import type { NumericSpec } from "../engine/numeric.ts";
export type QuestionType = "multiple_choice" | "short_answer" | "structured" | "essay";
export interface ExamQuestion {
 id:string; type:QuestionType; question:string; options?:string[]; correctOptionIndex?:number;
 marks:number; topic:string; difficulty:"easy"|"medium"|"hard"; modelAnswer?:string; markingCriteria?:string;
 numeric?:NumericSpec; syllabusIdentity?:unknown; offlineMarking?:unknown;
}
export interface GeneratedExam {
 subject:string; title:string; questions:ExamQuestion[]; totalMarks:number; durationMinutes:number; difficulty:string; topics:string[];
}
