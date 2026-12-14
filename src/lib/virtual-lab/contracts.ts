import type { CurriculumBoard, CurriculumLevel } from "@/lib/curriculum/syllabus";

export const VIRTUAL_LAB_SCHEMA_VERSION = 1 as const;

export type VirtualLabSubjectCode = "9700" | "9701" | "9702" | "9709" | "9618" | (string & {});
export type VirtualLabMode = "guided" | "independent" | "assessment";
export type VirtualLabPublicationStatus = "draft" | "review" | "published" | "retired";
export type SimulationFidelity = "conceptual" | "quantitative" | "procedural";
export type VirtualLabEvidenceType =
  | "simulated_activity"
  | "learner_recorded_measurement"
  | "written_practical_knowledge"
  | "learner_self_assessment"
  | "automated_check"
  | "teacher_review"
  | "verified_physical_hands_on";

export interface VirtualLabCurriculumReference {
  board: CurriculumBoard | (string & {});
  qualificationCode: string;
  level: CurriculumLevel | (string & {});
  subjectCode: VirtualLabSubjectCode;
  syllabusEdition: string;
  topicIds: string[];
  objectiveIds: string[];
  source: {
    title: string;
    url: string;
    publisher: string;
    retrievedAt: string;
    sections: string[];
  };
}

export interface VirtualLabApparatus {
  id: string;
  name: string;
  quantity?: number;
  unit?: string;
  notes?: string;
}

export interface VirtualLabSafetyControl {
  hazard: string;
  control: string;
  severity: "low" | "moderate" | "high";
  required: boolean;
}

export interface VirtualLabVariable {
  id: string;
  name: string;
  role: "independent" | "dependent" | "controlled";
  unit?: string;
  controlMethod?: string;
}

export interface VirtualLabSimulation {
  engineId: string;
  modelVersion: string;
  fidelity: SimulationFidelity;
  limitations: string[];
  deterministic: boolean;
}

export interface VirtualLabAssessment {
  supportedModes: VirtualLabMode[];
  rubricId?: string;
  evidenceTypes: VirtualLabEvidenceType[];
  selfAssessmentAllowed: boolean;
  teacherReviewRequired: boolean;
}

export interface VirtualLabActivity {
  schemaVersion: typeof VIRTUAL_LAB_SCHEMA_VERSION;
  id: string;
  version: number;
  title: string;
  description: string;
  status: VirtualLabPublicationStatus;
  provenance: {
    contentType: "original" | "adapted";
    sourceNotes: string[];
    originalityNotice?: string;
  };
  curriculum: VirtualLabCurriculumReference;
  investigation: {
    objective: string;
    apparatus: VirtualLabApparatus[];
    safetyControls: VirtualLabSafetyControl[];
    variables: VirtualLabVariable[];
    procedure: string[];
    prerequisites: string[];
  };
  simulation?: VirtualLabSimulation;
  requiredCapabilities: string[];
  expectedArtefactTypes: string[];
  offline: {
    supported: boolean;
    assetIds: string[];
    estimatedBytes?: number;
  };
  assessment: VirtualLabAssessment;
}

export interface VirtualLabValidationIssue {
  path: string;
  message: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const stringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(nonEmpty);

/** Runtime validation for imported/catalogue activity data. Never trusts JSON shape alone. */
export function validateVirtualLabActivity(value: unknown): VirtualLabValidationIssue[] {
  const issues: VirtualLabValidationIssue[] = [];
  if (!isRecord(value)) return [{ path: "$", message: "Activity must be an object." }];

  const requiredStrings = ["id", "title", "description"] as const;
  for (const key of requiredStrings) {
    if (!nonEmpty(value[key])) issues.push({ path: key, message: "Must be a non-empty string." });
  }
  if (value.schemaVersion !== VIRTUAL_LAB_SCHEMA_VERSION) {
    issues.push({ path: "schemaVersion", message: `Must equal supported schema version ${VIRTUAL_LAB_SCHEMA_VERSION}.` });
  }
  if (!Number.isInteger(value.version) || (value.version as number) < 1) {
    issues.push({ path: "version", message: "Must be a positive integer." });
  }
  if (!["draft", "review", "published", "retired"].includes(String(value.status))) {
    issues.push({ path: "status", message: "Unknown publication status." });
  }

  const curriculum = value.curriculum;
  if (!isRecord(curriculum)) {
    issues.push({ path: "curriculum", message: "Curriculum reference is required." });
  } else {
    for (const key of ["board", "qualificationCode", "level", "subjectCode", "syllabusEdition"] as const) {
      if (!nonEmpty(curriculum[key])) issues.push({ path: `curriculum.${key}`, message: "Must be a non-empty string." });
    }
    for (const key of ["topicIds", "objectiveIds"] as const) {
      if (!stringArray(curriculum[key])) issues.push({ path: `curriculum.${key}`, message: "Must be an array of non-empty identifiers." });
    }
    if (!isRecord(curriculum.source)) {
      issues.push({ path: "curriculum.source", message: "Source provenance is required." });
    } else {
      for (const key of ["title", "url", "publisher", "retrievedAt"] as const) {
        if (!nonEmpty(curriculum.source[key])) issues.push({ path: `curriculum.source.${key}`, message: "Must be a non-empty string." });
      }
      if (!stringArray(curriculum.source.sections)) issues.push({ path: "curriculum.source.sections", message: "Must identify at least the source sections as strings." });
    }
  }

  const investigation = value.investigation;
  if (!isRecord(investigation)) {
    issues.push({ path: "investigation", message: "Investigation definition is required." });
  } else {
    if (!nonEmpty(investigation.objective)) issues.push({ path: "investigation.objective", message: "Objective is required." });
    for (const key of ["apparatus", "safetyControls", "variables", "procedure", "prerequisites"] as const) {
      if (!Array.isArray(investigation[key])) issues.push({ path: `investigation.${key}`, message: "Must be an array." });
    }
    if (Array.isArray(investigation.apparatus)) investigation.apparatus.forEach((item, index) => {
      if (!isRecord(item) || !nonEmpty(item.id) || !nonEmpty(item.name)) issues.push({ path: `investigation.apparatus[${index}]`, message: "Each apparatus item needs an id and name." });
    });
    if (Array.isArray(investigation.safetyControls)) investigation.safetyControls.forEach((item, index) => {
      if (!isRecord(item) || !nonEmpty(item.hazard) || !nonEmpty(item.control) || !["low", "moderate", "high"].includes(String(item.severity)) || typeof item.required !== "boolean") {
        issues.push({ path: `investigation.safetyControls[${index}]`, message: "Each safety control needs a hazard, control, severity and required flag." });
      }
    });
    if (Array.isArray(investigation.variables)) investigation.variables.forEach((item, index) => {
      if (!isRecord(item) || !nonEmpty(item.id) || !nonEmpty(item.name) || !["independent", "dependent", "controlled"].includes(String(item.role))) {
        issues.push({ path: `investigation.variables[${index}]`, message: "Each variable needs an id, name and valid role." });
      }
    });
    if (!stringArray(investigation.procedure)) issues.push({ path: "investigation.procedure", message: "Procedure steps must be non-empty strings." });
    if (!stringArray(investigation.prerequisites)) issues.push({ path: "investigation.prerequisites", message: "Prerequisites must be strings." });
  }

  if (!stringArray(value.requiredCapabilities)) issues.push({ path: "requiredCapabilities", message: "Must be an array of capability identifiers." });
  if (!stringArray(value.expectedArtefactTypes)) issues.push({ path: "expectedArtefactTypes", message: "Must be an array of artefact type identifiers." });

  const offline = value.offline;
  if (!isRecord(offline) || typeof offline.supported !== "boolean" || !stringArray(offline.assetIds)) {
    issues.push({ path: "offline", message: "Offline support and asset identifiers must be explicit." });
  } else if (offline.estimatedBytes !== undefined && (!Number.isSafeInteger(offline.estimatedBytes) || (offline.estimatedBytes as number) < 0)) {
    issues.push({ path: "offline.estimatedBytes", message: "Must be a non-negative safe integer." });
  }

  const assessment = value.assessment;
  if (!isRecord(assessment)) {
    issues.push({ path: "assessment", message: "Assessment definition is required." });
  } else {
    if (!Array.isArray(assessment.supportedModes) || assessment.supportedModes.length === 0 || assessment.supportedModes.some(mode => !["guided", "independent", "assessment"].includes(String(mode)))) {
      issues.push({ path: "assessment.supportedModes", message: "At least one valid learning mode is required." });
    }
    if (!stringArray(assessment.evidenceTypes) || assessment.evidenceTypes.some(type => !["simulated_activity", "learner_recorded_measurement", "written_practical_knowledge", "learner_self_assessment", "automated_check", "teacher_review", "verified_physical_hands_on"].includes(type))) {
      issues.push({ path: "assessment.evidenceTypes", message: "Evidence types must use the explicit Virtual Lab evidence vocabulary." });
    }
    if (typeof assessment.selfAssessmentAllowed !== "boolean") issues.push({ path: "assessment.selfAssessmentAllowed", message: "Must be explicit." });
    if (typeof assessment.teacherReviewRequired !== "boolean") issues.push({ path: "assessment.teacherReviewRequired", message: "Must be explicit." });
  }

  if (value.simulation !== undefined) {
    const simulation = value.simulation;
    if (!isRecord(simulation)) {
      issues.push({ path: "simulation", message: "Must be an object when supplied." });
    } else {
      for (const key of ["engineId", "modelVersion"] as const) if (!nonEmpty(simulation[key])) issues.push({ path: `simulation.${key}`, message: "Must be a non-empty string." });
      if (!["conceptual", "quantitative", "procedural"].includes(String(simulation.fidelity))) issues.push({ path: "simulation.fidelity", message: "Unknown fidelity level." });
      if (!stringArray(simulation.limitations)) issues.push({ path: "simulation.limitations", message: "Limitations must be stated as strings." });
      if (typeof simulation.deterministic !== "boolean") issues.push({ path: "simulation.deterministic", message: "Must be explicit." });
    }
  }

  if (value.provenance !== undefined) {
    if (!isRecord(value.provenance) || !["original", "adapted"].includes(String(value.provenance.contentType)) || !stringArray(value.provenance.sourceNotes)) {
      issues.push({ path: "provenance", message: "Content provenance and source notes are required." });
    }
  } else {
    issues.push({ path: "provenance", message: "Content provenance is required." });
  }

  return issues;
}

export function isValidVirtualLabActivity(value: unknown): value is VirtualLabActivity {
  return validateVirtualLabActivity(value).length === 0;
}

/** Drafts may be previewed; only explicitly published, valid activities enter learner discovery. */
export function canDiscoverVirtualLabActivity(value: unknown): value is VirtualLabActivity {
  return isValidVirtualLabActivity(value) && value.status === "published";
}
