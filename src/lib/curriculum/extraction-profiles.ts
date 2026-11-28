import type { CurriculumExtractionProfile } from "./knowledge-extraction";

const COMMON_HEADINGS = [
  "syllabus content",
  "content overview",
  "content",
  "topics",
  "assessment",
  "assessment objectives",
  "examination format",
  "paper structure",
  "practical activities",
  "project requirements",
  "learning outcomes",
  "learning objectives",
  "competencies",
  "prerequisites",
  "progression",
  "terminology",
  "definitions",
  "resources",
  "guidance",
  "notes",
  "constraints",
];

const COMMON_ASSESSMENT_PATTERNS = [
  /assessment/i,
  /examination/i,
  /paper\s+(?:\d+|one|two|three|four)/i,
  /practical\s+(?:examination|assessment|paper)/i,
  /coursework/i,
  /school[- ]based assessment/i,
  /internal assessment/i,
];

const COMMON_PAPER_PATTERNS = [
  /paper\s+(?:\d+|one|two|three|four)/i,
  /component\s+(?:\d+|one|two|three|four)/i,
  /coursework/i,
  /practical\s+(?:paper|component)/i,
];

export const CURRICULUM_EXTRACTION_PROFILES: Record<string, CurriculumExtractionProfile> = {
  "cambridge-as-a-level-biology-9700-2028-2030": {
    cambridgeNumberedLearningOutcomes: true,
    topicHeadings: [
      "cell structure",
      "biological molecules",
      "enzymes",
      "cell membranes and transport",
      "the mitotic cell cycle",
      "nucleic acids and protein synthesis",
      "transport in plants",
      "transport in mammals",
      "gas exchange",
      "infectious diseases",
      "immunity",
      "energy and respiration",
      "photosynthesis",
      "homeostasis",
      "control and coordination",
      "inheritance",
      "selection and evolution",
      "classification, biodiversity and conservation",
      "genetic technology",
      ...COMMON_HEADINGS,
    ],
    // Explicitly classify each numbered syllabus topic as a topic. Merely
    // listing a heading in topicHeadings makes it recognizable, not typed.
    sectionKinds: {
      "cell structure": "topic",
      "biological molecules": "topic",
      enzymes: "topic",
      "cell membranes and transport": "topic",
      "the mitotic cell cycle": "topic",
      "nucleic acids and protein synthesis": "topic",
      "transport in plants": "topic",
      "transport in mammals": "topic",
      "gas exchange": "topic",
      "infectious diseases": "topic",
      immunity: "topic",
      "energy and respiration": "topic",
      photosynthesis: "topic",
      homeostasis: "topic",
      "control and coordination": "topic",
      inheritance: "topic",
      "selection and evolution": "topic",
      "classification, biodiversity and conservation": "topic",
      "genetic technology": "topic",
      "syllabus content": "content_scope",
      content: "content_scope",
      topics: "topic",
      "assessment objectives": "assessment_requirement",
      assessment: "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "practical activities": "practical_activity",
      "learning outcomes": "learning_outcome",
      guidance: "guidance",
      notes: "note",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },

  "zimsec-syllabi": {
    topicHeadings: [
      ...COMMON_HEADINGS,
      "hardware and software",
      "application of computer science",
      "data representation",
      "communication networks and the internet",
      "security and ethics",
      "systems analysis and design",
      "algorithm design and problem solving",
      "programming",
      "databases",
      "web design",
      "technopreneurship",
    ],
    sectionKinds: {
      "syllabus content": "content_scope",
      "assessment objectives": "assessment_requirement",
      assessment: "assessment_requirement",
      "paper structure": "paper_component",
      "examination format": "examination_format",
      "practical activities": "practical_activity",
      "project requirements": "project_requirement",
    },
    objectiveCodePattern: "^(?:4\\.(?:[1-9]|10)|8\\.(?:1[2-9]|2[0-9]|3[0-9]|4[0-4]))$",
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },


  "cambridge-as-a-level-chemistry-9701": {
    topicHeadings: [
      "atomic structure", "atoms, molecules and stoichiometry", "chemical bonding", "states of matter",
      "chemical energetics", "electrochemistry", "equilibria", "reaction kinetics",
      "the periodic table: chemical periodicity", "group 2", "group 17", "nitrogen and sulfur",
      "an introduction to AS Level organic chemistry", "hydrocarbons", "halogen compounds", "hydroxy compounds",
      "carbonyl compounds", "carboxylic acids and derivatives", "nitrogen compounds", "polymerisation",
      "organic synthesis", "analytical techniques", "chemistry of transition elements",
      ...COMMON_HEADINGS,
    ],
    sectionKinds: {
      "assessment objectives": "assessment_requirement",
      assessment: "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "practical assessment": "practical_activity",
      "additional information": "resource",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },

  "cambridge-as-a-level-physics-9702": {
    topicHeadings: [
      "physical quantities and units", "kinematics", "dynamics", "forces, density and pressure",
      "work, energy and power", "deformation of solids", "waves", "superposition", "electricity",
      "d.c. circuits", "particle physics", "motion in a circle", "gravitational fields", "temperature",
      "ideal gases", "thermodynamics", "oscillations", "electric fields", "capacitance", "magnetic fields",
      "alternating currents", "quantum physics", "nuclear physics", "medical physics", "astronomy and cosmology",
      ...COMMON_HEADINGS,
    ],
    sectionKinds: {
      "assessment objectives": "assessment_requirement",
      assessment: "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "practical assessment": "practical_activity",
      guidance: "guidance",
      "additional information": "resource",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },

  // Cambridge syllabus documents are intentionally conservative here. Their
  // numbered content sections are not automatically objectives. A future
  // board-specific profile can add verified objective/learning-outcome codes.
  "cambridge-igcse-computer-science-0478": {
    topicHeadings: COMMON_HEADINGS,
    sectionKinds: {
      "syllabus content": "content_scope",
      assessment: "assessment_requirement",
      "assessment objectives": "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "learning objectives": "learning_outcome",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },

  "cambridge-o-level-computer-science-2210": {
    topicHeadings: COMMON_HEADINGS,
    sectionKinds: {
      "syllabus content": "content_scope",
      assessment: "assessment_requirement",
      "assessment objectives": "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "learning objectives": "learning_outcome",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },

  "cambridge-as-a-level-computer-science-9618": {
    topicHeadings: COMMON_HEADINGS,
    sectionKinds: {
      "syllabus content": "content_scope",
      assessment: "assessment_requirement",
      "assessment objectives": "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "learning objectives": "learning_outcome",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },


  "cambridge-9609-2026-2028": {
    // Business syllabus statements use three-part numbered codes. Keep them
    // as draft objectives until the full document is reconciled and reviewed.
    objectiveCodePattern: "^\\d+(?:\\.\\d+){2}$",
    topicHeadings: COMMON_HEADINGS,
    sectionKinds: {
      "content overview": "content_scope",
      "assessment objectives": "assessment_requirement",
      assessment: "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "command words": "terminology",
      "ratios to support analysis of published accounts": "content_scope",
      guidance: "guidance",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },
  "cambridge-9609-2029": {
    objectiveCodePattern: "^\\d+(?:\\.\\d+){2}$",
    topicHeadings: COMMON_HEADINGS,
    sectionKinds: {
      "content overview": "content_scope",
      "assessment objectives": "assessment_requirement",
      assessment: "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "command words": "terminology",
      guidance: "guidance",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },
  "cambridge-9696-2027-2029": {
    // Geography uses three-part content codes and choice-based A Level
    // options. The option model is retained in source evidence for review.
    objectiveCodePattern: "^\\d+(?:\\.\\d+){2}$",
    topicHeadings: COMMON_HEADINGS,
    sectionKinds: {
      "content overview": "content_scope",
      "assessment objectives": "assessment_requirement",
      assessment: "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      "geographical skills": "skill",
      "resource skills": "skill",
      "geography fieldwork and geographical investigations": "practical_activity",
      "command words": "terminology",
      guidance: "guidance",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },

  "cambridge-9708-2026-2028": {
    // Cambridge Economics 9708 publishes numbered content statements as
    // three-part codes (e.g. 1.1.1), not a separate "Learning outcomes" block.
    objectiveCodePattern: "^\\d+(?:\\.\\d+){2}$",
    topicHeadings: COMMON_HEADINGS,
    sectionKinds: {
      "content overview": "content_scope",
      "assessment objectives": "assessment_requirement",
      assessment: "assessment_requirement",
      "examination format": "examination_format",
      "paper structure": "paper_component",
      guidance: "guidance",
      "command words": "terminology",
      "changes to this syllabus": "note",
    },
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  },

};

export function getCurriculumExtractionProfile(sourceId: string): CurriculumExtractionProfile {
  return CURRICULUM_EXTRACTION_PROFILES[sourceId] ?? {
    topicHeadings: COMMON_HEADINGS,
    assessmentPatterns: COMMON_ASSESSMENT_PATTERNS,
    paperPatterns: COMMON_PAPER_PATTERNS,
  };
}
