import type { EngineSubject } from "./types";

/**
 * Conservative outcome-level candidate links from verified Cambridge curriculum
 * records to deterministic generators. Only listed outcomes are mapped; each
 * topic remains partial and is not a claim of full syllabus coverage.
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
  /** Exact verified learning outcomes and the generator forms that assess them. */
  outcomeMappings: Array<{ knowledgeKey: string; generatorIds: string[] }>;
  generatorIds: string[];
  limitations: string[];
}

const PHYSICS_9702: CurriculumGeneratorCoverage[] = [
  { topicKey: "1.4", outcomeMappings: [{"knowledgeKey":"outcome|1.4|3","generatorIds":["physics.vector-resolution-horizontal"]}], topicTitle: "Scalars and vectors", generatorIds: ["physics.vector-resolution-horizontal"], limitations: ["Only a narrow component-resolution question form is present; vector addition and subtraction are not comprehensively assessed."] },
  { topicKey: "2.1", outcomeMappings: [{"knowledgeKey":"outcome|2.1|7","generatorIds":["physics.suvat-v","physics.suvat-s"]}], topicTitle: "Equations of motion", generatorIds: ["physics.suvat-v","physics.suvat-s"], limitations: ["Limited constant-acceleration numerical forms; graph interpretation and the full range of motion problems are not covered."] },
  { topicKey: "3.1", outcomeMappings: [{"knowledgeKey":"outcome|3.1|2","generatorIds":["physics.newton-second"]}], topicTitle: "Momentum and Newton's laws of motion", generatorIds: ["physics.newton-second"], limitations: ["Newton's second-law numerical cases only; other Newton's laws and qualitative explanations are not represented."] },
  { topicKey: "4.2", outcomeMappings: [{"knowledgeKey":"outcome|4.2|1","generatorIds":["physics.equilibrium-moments-beam"]}], topicTitle: "Equilibrium of forces", generatorIds: ["physics.equilibrium-moments-beam"], limitations: ["A beam moment-balance calculation only; resultant-force conditions and vector triangles are not assessed."] },
  { topicKey: "6.1", outcomeMappings: [{"knowledgeKey":"outcome|6.1|4","generatorIds":["physics.hookes-law-spring-constant"]}], topicTitle: "Stress and strain", generatorIds: ["physics.hookes-law-spring-constant"], limitations: ["A spring force-extension calculation is available; stress, strain, Young modulus and graph interpretation are not covered by this mapping."] },
  { topicKey: "3.3", outcomeMappings: [{"knowledgeKey":"outcome|3.3|2","generatorIds":["physics.momentum-collision","physics.momentum-opposite-directions","physics.momentum-two-stage-collisions"]}], topicTitle: "Linear momentum and its conservation", generatorIds: ["physics.momentum-collision","physics.momentum-opposite-directions","physics.momentum-two-stage-collisions"], limitations: ["Numeric collision and impulse forms only; not a complete treatment of all syllabus outcomes."] },
  { topicKey: "4.1", outcomeMappings: [{"knowledgeKey":"outcome|4.1|2","generatorIds":["physics.moment-of-force"]}], topicTitle: "Turning effects of forces", generatorIds: ["physics.moment-of-force"], limitations: ["Perpendicular-force moment calculation only; centre of gravity and couples are not assessed."] },
  { topicKey: "4.3", outcomeMappings: [{"knowledgeKey":"outcome|4.3|1","generatorIds":["physics.density"]},{"knowledgeKey":"outcome|4.3|2","generatorIds":["physics.pressure"]}], topicTitle: "Density and pressure", generatorIds: ["physics.density","physics.pressure"], limitations: ["Basic density and pressure calculations only; fluid pressure depth and broader applications need review."] },
  { topicKey: "5.1", outcomeMappings: [{"knowledgeKey":"outcome|5.1|1","generatorIds":["physics.work-done"]},{"knowledgeKey":"outcome|5.1|2","generatorIds":["physics.energy-conservation"]},{"knowledgeKey":"outcome|5.1|3","generatorIds":["physics.efficiency-energy","physics.useful-power-efficiency"]},{"knowledgeKey":"outcome|5.1|4","generatorIds":["physics.efficiency-energy","physics.useful-power-efficiency"]},{"knowledgeKey":"outcome|5.1|5","generatorIds":["physics.power"]},{"knowledgeKey":"outcome|5.1|6","generatorIds":["physics.power"]},{"knowledgeKey":"outcome|5.1|7","generatorIds":["physics.power-from-force-velocity"]}], topicTitle: "Energy conservation", generatorIds: ["physics.work-done","physics.energy-conservation","physics.efficiency-energy","physics.useful-power-efficiency","physics.power","physics.power-from-force-velocity"], limitations: ["Selected energy accounting and efficiency calculations; not all conservation contexts."] },
  { topicKey: "5.2", outcomeMappings: [{"knowledgeKey":"outcome|5.2|2","generatorIds":["physics.gravitational-pe"]},{"knowledgeKey":"outcome|5.2|4","generatorIds":["physics.kinetic-energy"]}], topicTitle: "Gravitational potential energy and kinetic energy", generatorIds: ["physics.kinetic-energy","physics.gravitational-pe"], limitations: ["Basic scalar energy calculations only."] },
  { topicKey: "6.2", outcomeMappings: [{"knowledgeKey":"outcome|6.2|4","generatorIds":["physics.elastic-potential-energy"]}], topicTitle: "Elastic and plastic behaviour", generatorIds: ["physics.elastic-potential-energy"], limitations: ["Elastic potential energy calculation only; graph interpretation and elastic/plastic distinctions are not assessed."] },
  { topicKey: "7.1", outcomeMappings: [{"knowledgeKey":"outcome|7.1|5","generatorIds":["physics.wave-speed"]}], topicTitle: "Progressive waves", generatorIds: ["physics.wave-speed"], limitations: ["Wave-speed relation only; intensity, energy transfer and graphical wave analysis are not covered."] },
  { topicKey: "9.3", outcomeMappings: [{"knowledgeKey":"outcome|9.3|2","generatorIds":["physics.ohms-law"]},{"knowledgeKey":"outcome|9.3|5","generatorIds":["physics.ohms-law"]}], topicTitle: "Resistance and resistivity", generatorIds: ["physics.ohms-law"], limitations: ["V = IR only; resistivity, I-V characteristics, filament lamps, LDRs and thermistors are not assessed."] },
  { topicKey: "12.2", outcomeMappings: [{"knowledgeKey":"outcome|12.2|4","generatorIds":["physics.centripetal-force"]}], topicTitle: "Centripetal acceleration", generatorIds: ["physics.centripetal-force"], limitations: ["Centripetal force numerical form only; acceleration and full circular-motion relationships need additional generators."] },
  { topicKey: "14.3", outcomeMappings: [{"knowledgeKey":"outcome|14.3|1","generatorIds":["physics.specific-heat-capacity-energy"]}], topicTitle: "Specific heat capacity and specific latent heat", generatorIds: ["physics.specific-heat-capacity-energy"], limitations: ["Specific heat capacity only; latent heat is not covered."] },
  { topicKey: "23.2", outcomeMappings: [{"knowledgeKey":"outcome|23.2|4","generatorIds":["physics.half-life"]}], topicTitle: "Radioactive decay", generatorIds: ["physics.half-life"], limitations: ["Half-life calculations only; decay equations and nuclear models are not covered."] },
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
