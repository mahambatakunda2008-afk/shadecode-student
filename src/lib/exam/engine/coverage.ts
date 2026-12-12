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
  outcomeMappings: Array<{ knowledgeKey: string; objectiveKeys: string[]; generatorIds: string[] }>;
  generatorIds: string[];
  limitations: string[];
}

const PHYSICS_9702: CurriculumGeneratorCoverage[] = [
  { topicKey: "1.4", outcomeMappings: [{"knowledgeKey":"outcome|1.4|3","objectiveKeys":["a47447ac-3e6f-4989-b561-20e0ffbedb2f"],"generatorIds":["physics.vector-resolution-horizontal"]}], topicTitle: "Scalars and vectors", generatorIds: ["physics.vector-resolution-horizontal"], limitations: ["Only a narrow component-resolution question form is present; vector addition and subtraction are not comprehensively assessed."] },
  { topicKey: "2.1", outcomeMappings: [{"knowledgeKey":"outcome|2.1|3","objectiveKeys":["2b4f1c6a-ecee-4eb5-9403-61f9d1f2d55a"],"generatorIds":["physics.displacement-from-velocity-time-graph"]},{"knowledgeKey":"outcome|2.1|4","objectiveKeys":["cf0b5e27-e46b-4fb3-973d-d5f1561889fc"],"generatorIds":["physics.velocity-from-displacement-time-graph"]},{"knowledgeKey":"outcome|2.1|5","objectiveKeys":["56075c52-6312-4b93-89d8-00ed6c6db226"],"generatorIds":["physics.acceleration-from-data"]},{"knowledgeKey":"outcome|2.1|7","objectiveKeys":["6644c9ed-7531-4f18-95cc-5383e7238287"],"generatorIds":["physics.suvat-v","physics.suvat-s"]}], topicTitle: "Equations of motion", generatorIds: ["physics.suvat-v","physics.suvat-s","physics.displacement-from-velocity-time-graph","physics.velocity-from-displacement-time-graph","physics.acceleration-from-data"], limitations: ["Graph outcomes are represented by straight-line numerical forms only; graph sketching, curved graphs and qualitative interpretation are not covered. Constant-acceleration equations are also limited to the listed forms."] },
  { topicKey: "3.1", outcomeMappings: [{"knowledgeKey":"outcome|3.1|2","objectiveKeys":["c445127c-a12e-476f-bd00-d0f019835423"],"generatorIds":["physics.newton-second"]}], topicTitle: "Momentum and Newton's laws of motion", generatorIds: ["physics.newton-second"], limitations: ["Newton's second-law numerical cases only; other Newton's laws and qualitative explanations are not represented."] },
  { topicKey: "4.2", outcomeMappings: [{"knowledgeKey":"outcome|4.2|1","objectiveKeys":["41c85d93-a84f-40e2-bbec-30f8bba0c919"],"generatorIds":["physics.equilibrium-moments-beam"]}], topicTitle: "Equilibrium of forces", generatorIds: ["physics.equilibrium-moments-beam"], limitations: ["A beam moment-balance calculation only; resultant-force conditions and vector triangles are not assessed."] },
  { topicKey: "6.1", outcomeMappings: [{"knowledgeKey":"outcome|6.1|3","objectiveKeys":["25fa6fab-af97-4330-add5-125ce6daf776"],"generatorIds":["physics.hookes-law-spring-constant"]},{"knowledgeKey":"outcome|6.1|4","objectiveKeys":["3ca4c0a9-63bb-45d4-b0fb-836603a7e31b"],"generatorIds":["physics.hookes-law-spring-constant"]}], topicTitle: "Stress and strain", generatorIds: ["physics.hookes-law-spring-constant"], limitations: ["The spring force-extension question tests Hooke's law through a spring-constant calculation; direct force/extension prediction, stress, strain, Young modulus and graph interpretation are not covered by this mapping."] },
  { topicKey: "3.3", outcomeMappings: [{"knowledgeKey":"outcome|3.3|2","objectiveKeys":["58ef434c-cfde-464e-9af4-61dfbdfb21f4"],"generatorIds":["physics.momentum-collision","physics.momentum-opposite-directions","physics.momentum-two-stage-collisions"]}], topicTitle: "Linear momentum and its conservation", generatorIds: ["physics.momentum-collision","physics.momentum-opposite-directions","physics.momentum-two-stage-collisions"], limitations: ["Numeric collision and impulse forms only; not a complete treatment of all syllabus outcomes."] },
  { topicKey: "4.1", outcomeMappings: [{"knowledgeKey":"outcome|4.1|2","objectiveKeys":["f1d4a9ae-7fb7-4aef-81e2-b72468d86b5d"],"generatorIds":["physics.moment-of-force"]}], topicTitle: "Turning effects of forces", generatorIds: ["physics.moment-of-force"], limitations: ["Perpendicular-force moment calculation only; centre of gravity and couples are not assessed."] },
  { topicKey: "4.3", outcomeMappings: [{"knowledgeKey":"outcome|4.3|1","objectiveKeys":["edff6ca8-70fd-4738-8a3f-9b3475d250a2"],"generatorIds":["physics.density"]},{"knowledgeKey":"outcome|4.3|2","objectiveKeys":["27caff18-31b9-4afe-83e9-eb0b89119b62"],"generatorIds":["physics.pressure"]},{"knowledgeKey":"outcome|4.3|4","objectiveKeys":["2a4b17a3-360e-4966-b7c3-26f8aa619d1e"],"generatorIds":["physics.hydrostatic-pressure"]},{"knowledgeKey":"outcome|4.3|6","objectiveKeys":["377e6c4c-0d3d-46ba-9899-24bb846fa07e"],"generatorIds":["physics.upthrust"]}], topicTitle: "Density and pressure", generatorIds: ["physics.density","physics.pressure","physics.hydrostatic-pressure","physics.upthrust"], limitations: ["Numerical forms for density, pressure, hydrostatic pressure and upthrust only; derivation and qualitative explanation are not assessed."] },
  { topicKey: "5.1", outcomeMappings: [{"knowledgeKey":"outcome|5.1|1","objectiveKeys":["a94c6aab-8ba4-4427-97fb-53938d2589b0"],"generatorIds":["physics.work-done"]},{"knowledgeKey":"outcome|5.1|2","objectiveKeys":["8051b0a6-1a90-4c3a-8734-42677b46aefd"],"generatorIds":["physics.energy-conservation"]},{"knowledgeKey":"outcome|5.1|3","objectiveKeys":["3e120fb3-0dce-42f6-bdcb-dd4cbae5e1f2"],"generatorIds":["physics.efficiency-energy","physics.useful-power-efficiency"]},{"knowledgeKey":"outcome|5.1|4","objectiveKeys":["5f44c6d1-7eaa-468e-9b9a-8d717219af4a"],"generatorIds":["physics.efficiency-energy","physics.useful-power-efficiency"]},{"knowledgeKey":"outcome|5.1|5","objectiveKeys":["35bc7c02-3df2-495c-9e9a-6673c19d775e"],"generatorIds":["physics.power"]},{"knowledgeKey":"outcome|5.1|6","objectiveKeys":["b91e5c3c-73fa-4fa5-9738-615e67b6e33a"],"generatorIds":["physics.power"]},{"knowledgeKey":"outcome|5.1|7","objectiveKeys":["0c93fdf6-4bee-49b2-a5b4-3bf297d01411"],"generatorIds":["physics.power-from-force-velocity"]}], topicTitle: "Energy conservation", generatorIds: ["physics.work-done","physics.energy-conservation","physics.efficiency-energy","physics.useful-power-efficiency","physics.power","physics.power-from-force-velocity"], limitations: ["Selected energy accounting and efficiency calculations; not all conservation contexts."] },
  { topicKey: "5.2", outcomeMappings: [{"knowledgeKey":"outcome|5.2|2","objectiveKeys":["e432fa2f-603a-4608-81fb-1adf2840e1dd"],"generatorIds":["physics.gravitational-pe"]},{"knowledgeKey":"outcome|5.2|4","objectiveKeys":["6669103d-7a83-4adf-9e8f-c9daa82042ee"],"generatorIds":["physics.kinetic-energy"]}], topicTitle: "Gravitational potential energy and kinetic energy", generatorIds: ["physics.kinetic-energy","physics.gravitational-pe"], limitations: ["Basic scalar energy calculations only."] },
  { topicKey: "6.2", outcomeMappings: [{"knowledgeKey":"outcome|6.2|4","objectiveKeys":["370666b1-75c0-40d3-9c41-6e7bf4b1245e"],"generatorIds":["physics.elastic-potential-energy"]}], topicTitle: "Elastic and plastic behaviour", generatorIds: ["physics.elastic-potential-energy"], limitations: ["Elastic potential energy calculation only; graph interpretation and elastic/plastic distinctions are not assessed."] },
  { topicKey: "7.1", outcomeMappings: [{"knowledgeKey":"outcome|7.1|5","objectiveKeys":["4cb72cd9-6a4c-48e1-ac37-986735808cb7"],"generatorIds":["physics.wave-speed"]}], topicTitle: "Progressive waves", generatorIds: ["physics.wave-speed"], limitations: ["Wave-speed relation only; intensity, energy transfer and graphical wave analysis are not covered."] },
  { topicKey: "9.1", outcomeMappings: [{"knowledgeKey":"outcome|9.1|3","objectiveKeys":["237bd06c-fbb5-4570-84da-aa1042710378"],"generatorIds":["physics.charge-current-time"]},{"knowledgeKey":"outcome|9.1|4","objectiveKeys":["8188bf5b-d3d4-4a9c-9a3f-1f82589b5655"],"generatorIds":["physics.microscopic-current"]}], topicTitle: "Electric current", generatorIds: ["physics.charge-current-time","physics.microscopic-current"], limitations: ["Numerical Q = It and I = Anvq calculations only; charge quantisation is not assessed."] },
  { topicKey: "9.3", outcomeMappings: [{"knowledgeKey":"outcome|9.3|2","objectiveKeys":["6b2ec9c7-45cd-4c24-a103-f2cf9f1b27f5"],"generatorIds":["physics.ohms-law"]},{"knowledgeKey":"outcome|9.3|5","objectiveKeys":["4dbb414a-e85e-4691-948a-60a50dfc310b"],"generatorIds":["physics.ohms-law"]},{"knowledgeKey":"outcome|9.3|6","objectiveKeys":["212e2d21-87af-42a3-bd27-6c2eadb86a43"],"generatorIds":["physics.electrical-resistivity"]}], topicTitle: "Resistance and resistivity", generatorIds: ["physics.ohms-law","physics.electrical-resistivity"], limitations: ["V = IR and R = ρL/A numerical forms only; component I–V characteristics are not assessed."] },
  { topicKey: "12.2", outcomeMappings: [{"knowledgeKey":"outcome|12.2|4","objectiveKeys":["a622166c-c599-4e48-beb1-fa0cddc045b9"],"generatorIds":["physics.centripetal-force"]}], topicTitle: "Centripetal acceleration", generatorIds: ["physics.centripetal-force"], limitations: ["Centripetal force numerical form only; acceleration and full circular-motion relationships need additional generators."] },
  { topicKey: "14.3", outcomeMappings: [{"knowledgeKey":"outcome|14.3|1","objectiveKeys":["53b818f0-e665-4b08-8da2-9d92a92468a2"],"generatorIds":["physics.specific-heat-capacity-energy"]},{"knowledgeKey":"outcome|14.3|2","objectiveKeys":["184225d5-2f2e-45c8-b3cd-860da27efade"],"generatorIds":["physics.specific-latent-heat-energy"]}], topicTitle: "Specific heat capacity and specific latent heat", generatorIds: ["physics.specific-heat-capacity-energy","physics.specific-latent-heat-energy"], limitations: ["Numerical specific heat capacity and latent-heat calculations only; heating/cooling curves and qualitative distinctions between fusion and vaporisation are not assessed."] },
  { topicKey: "23.2", outcomeMappings: [{"knowledgeKey":"outcome|23.2|4","objectiveKeys":["ce890f1d-2be1-49d8-86b8-60ba3547559c"],"generatorIds":["physics.half-life"]}], topicTitle: "Radioactive decay", generatorIds: ["physics.half-life"], limitations: ["Half-life calculations only; decay equations and nuclear models are not covered."] },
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
