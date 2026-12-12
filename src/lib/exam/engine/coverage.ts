import type { EngineSubject } from "./types";

/**
 * Conservative topic-level links from verified Cambridge curriculum topics to
 * existing deterministic generators. These are candidate links, not claims
 * that every learning outcome in a topic is assessed.
 *
 * Keep status "partial" until individual objective_keys have been reviewed and
 * linked to suitable question types by a subject reviewer.
 */
export type CurriculumCoverageStatus = "partial" | "uncovered";

export interface CurriculumGeneratorCoverage {
  board: "Cambridge International";
  syllabusId: string;
  syllabusVersion: string;
  subjectId: string;
  subject: EngineSubject;
  topicKey: string;
  topicTitle: string;
  status: CurriculumCoverageStatus;
  mappingLevel: "outcome_candidate";
  /** Exact verified learning-outcome knowledge keys with a matching generator form. */
  supportedOutcomeKeys: string[];
  generatorIds: string[];
  limitations: string[];
}

const PHYSICS_9702: CurriculumGeneratorCoverage[] = [
  { topicKey: "1.3", supportedOutcomeKeys: ["outcome|1.3|3"],  topicTitle: "Errors and uncertainties", generatorIds: ["physics.practical-repeat-readings", "physics.practical-percentage-uncertainty"], limitations: ["Does not assess all systematic/random error concepts or derived-quantity uncertainty cases."] },
  { topicKey: "1.4", supportedOutcomeKeys: ["outcome|1.4|3"],  topicTitle: "Scalars and vectors", generatorIds: ["physics.vector-resolution-horizontal"], limitations: ["Only a narrow component-resolution question form is present; vector addition and subtraction are not comprehensively assessed."] },
  { topicKey: "2.1", supportedOutcomeKeys: ["outcome|2.1|5","outcome|2.1|7"],  topicTitle: "Equations of motion", generatorIds: ["physics.suvat-v", "physics.suvat-s", "physics.acceleration-from-data", "physics.acceleration-from-velocity-time"], limitations: ["Limited constant-acceleration numerical forms; graph interpretation and the full range of motion problems are not covered."] },
  { topicKey: "3.1", supportedOutcomeKeys: ["outcome|3.1|2"],  topicTitle: "Momentum and Newton's laws of motion", generatorIds: ["physics.newton-second"], limitations: ["Newton's second-law numerical cases only; other Newton's laws and qualitative explanations are not represented."] },
  { topicKey: "4.2", supportedOutcomeKeys: ["outcome|4.2|1"],  topicTitle: "Equilibrium of forces", generatorIds: ["physics.equilibrium-moments-beam"], limitations: ["A beam moment-balance calculation only; resultant-force conditions and vector triangles are not assessed."] },
  { topicKey: "6.1", supportedOutcomeKeys: ["outcome|6.1|3","outcome|6.1|4"],  topicTitle: "Stress and strain", generatorIds: ["physics.hookes-law-spring-constant"], limitations: ["A spring force-extension calculation is available; stress, strain, Young modulus and graph interpretation are not covered by this mapping."] },
  { topicKey: "3.3", supportedOutcomeKeys: ["outcome|3.3|2"],  topicTitle: "Linear momentum and its conservation", generatorIds: ["physics.momentum-collision", "physics.momentum-opposite-directions", "physics.momentum-two-stage-collisions", "physics.final-velocity-from-impulse", "physics.impulse-from-force-time", "physics.impulse-trapezoidal-force-time-graph", "physics.impulse-triangular-force-time-graph", "physics.impulse-change-in-momentum"], limitations: ["Numeric collision and impulse forms only; not a complete treatment of all syllabus outcomes."] },
  { topicKey: "4.1", supportedOutcomeKeys: ["outcome|4.1|2"],  topicTitle: "Turning effects of forces", generatorIds: ["physics.moment-of-force"], limitations: ["Perpendicular-force moment calculation only; centre of gravity and couples are not assessed."] },
  { topicKey: "4.3", supportedOutcomeKeys: ["outcome|4.3|1","outcome|4.3|2"],  topicTitle: "Density and pressure", generatorIds: ["physics.density", "physics.pressure"], limitations: ["Basic density and pressure calculations only; fluid pressure depth and broader applications need review."] },
  { topicKey: "5.1", supportedOutcomeKeys: ["outcome|5.1|1","outcome|5.1|2","outcome|5.1|3","outcome|5.1|4","outcome|5.1|5","outcome|5.1|6","outcome|5.1|7"],  topicTitle: "Energy conservation", generatorIds: ["physics.energy-conservation", "physics.efficiency-energy", "physics.useful-power-efficiency", "physics.work-done", "physics.power", "physics.power-from-force-velocity", "physics.elastic-potential-energy"], limitations: ["Selected energy accounting and efficiency calculations; not all conservation contexts."] },
  { topicKey: "5.2", supportedOutcomeKeys: ["outcome|5.2|2","outcome|5.2|4"],  topicTitle: "Gravitational potential energy and kinetic energy", generatorIds: ["physics.kinetic-energy", "physics.gravitational-pe"], limitations: ["Basic scalar energy calculations only."] },
  { topicKey: "6.2", supportedOutcomeKeys: ["outcome|6.2|4"],  topicTitle: "Elastic and plastic behaviour", generatorIds: ["physics.elastic-potential-energy"], limitations: ["Elastic potential energy calculation only; graph interpretation and elastic/plastic distinctions are not assessed."] },
  { topicKey: "7.1", supportedOutcomeKeys: ["outcome|7.1|5"],  topicTitle: "Progressive waves", generatorIds: ["physics.wave-speed"], limitations: ["Wave-speed relation only; intensity, energy transfer and graphical wave analysis are not covered."] },
  { topicKey: "9.3", supportedOutcomeKeys: ["outcome|9.3|2","outcome|9.3|5"],  topicTitle: "Resistance and resistivity", generatorIds: ["physics.ohms-law"], limitations: ["V = IR only; resistivity, I-V characteristics, filament lamps, LDRs and thermistors are not assessed."] },
  { topicKey: "12.2", supportedOutcomeKeys: ["outcome|12.2|4"],  topicTitle: "Centripetal acceleration", generatorIds: ["physics.centripetal-force"], limitations: ["Centripetal force numerical form only; acceleration and full circular-motion relationships need additional generators."] },
  { topicKey: "14.3", supportedOutcomeKeys: ["outcome|14.3|1"],  topicTitle: "Specific heat capacity and specific latent heat", generatorIds: ["physics.specific-heat-capacity-energy"], limitations: ["Specific heat capacity only; latent heat is not covered."] },
  { topicKey: "23.2", supportedOutcomeKeys: ["outcome|23.2|4"],  topicTitle: "Radioactive decay", generatorIds: ["physics.half-life"], limitations: ["Half-life calculations only; decay equations and nuclear models are not covered."] },
].map((entry) => ({
  board: "Cambridge International" as const,
  syllabusId: "9702",
  syllabusVersion: "2025-2027",
  subjectId: "physics",
  subject: "Physics" as const,
  status: "partial" as const,
  mappingLevel: "outcome_candidate" as const,
  ...entry,
}));

export const CURRICULUM_GENERATOR_COVERAGE: CurriculumGeneratorCoverage[] = PHYSICS_9702;

export function coverageForCurriculumTopic(input: {
  board: string;
  syllabusId: string;
  syllabusVersion: string;
  subjectId: string;
  topicKey: string;
}): CurriculumGeneratorCoverage | null {
  return CURRICULUM_GENERATOR_COVERAGE.find((entry) =>
    entry.board === input.board &&
    entry.syllabusId === input.syllabusId &&
    entry.syllabusVersion === input.syllabusVersion &&
    entry.subjectId === input.subjectId &&
    entry.topicKey === input.topicKey
  ) ?? null;
}
