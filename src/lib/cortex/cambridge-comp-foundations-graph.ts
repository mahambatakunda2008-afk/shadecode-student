import type { CortexKnowledgeGraph } from "./knowledge-graph";

/**
 * Small curriculum-grounded expansion across Cambridge 9709 Mathematics and
 * 9702 Physics. Parent-child edges encode explicit syllabus topic membership,
 * not inferred prerequisite order or causal dependence.
 *
 * 9709 source (2026-2027): https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf
 * 9702 source (2025-2027): https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf
 *
 * This pack intentionally excludes Cambridge 9618 candidate requirements:
 * the repository marks those mappings draft pending syllabus reconciliation.
 */
export const CAMBRIDGE_COMP_FOUNDATIONS_GRAPH: CortexKnowledgeGraph = {
  graphId: "cambridge-comp-foundations-9709-9702",
  version: 1,
  nodes: [
  {
    "conceptId": "cambridge.9709.2026-2027.pure-mathematics-1",
    "label": "Pure Mathematics 1",
    "description": "Cambridge 9709 Pure Mathematics 1 topic group.",
    "domainId": "cambridge.9709.2026-2027.mathematics",
    "curriculumRefs": [
      "9709.topic.1"
    ],
    "level": 1,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9709.2026-2027.p1-functions",
    "label": "Functions",
    "description": "Function notation, domain, range, inverse and composite functions.",
    "domainId": "cambridge.9709.2026-2027.mathematics",
    "curriculumRefs": [
      "9709.scope.1.2"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9709.2026-2027.p1-differentiation",
    "label": "Differentiation",
    "description": "Derivatives, gradients, tangents, normals, rates of change and stationary points.",
    "domainId": "cambridge.9709.2026-2027.mathematics",
    "curriculumRefs": [
      "9709.scope.1.7"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9709.2026-2027.p1-integration",
    "label": "Integration",
    "description": "Reverse differentiation, definite integrals, areas and volumes of revolution.",
    "domainId": "cambridge.9709.2026-2027.mathematics",
    "curriculumRefs": [
      "9709.scope.1.8"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.kinematics",
    "label": "Kinematics",
    "description": "Cambridge 9702 kinematics topic group.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.section.2"
    ],
    "level": 1,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.equations-of-motion",
    "label": "Equations of motion",
    "description": "Displacement, velocity, acceleration, motion graphs and uniformly accelerated motion.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.topic.2.1"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.waves",
    "label": "Waves",
    "description": "Cambridge 9702 waves topic group.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.section.7"
    ],
    "level": 1,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.progressive-waves",
    "label": "Progressive waves",
    "description": "Wave properties and progressive-wave descriptions.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.topic.7.1"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.transverse-longitudinal",
    "label": "Transverse and longitudinal waves",
    "description": "Distinguishing transverse and longitudinal wave motion.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.topic.7.2"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.electricity",
    "label": "Electricity",
    "description": "Cambridge 9702 electricity topic group.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.section.9"
    ],
    "level": 1,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.electric-current",
    "label": "Electric current",
    "description": "Electric current and charge flow.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.topic.9.1"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.potential-difference-power",
    "label": "Potential difference and power",
    "description": "Potential difference, electrical energy and power.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.topic.9.2"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  },
  {
    "conceptId": "cambridge.9702.2025-2027.resistance-resistivity",
    "label": "Resistance and resistivity",
    "description": "Resistance, resistivity and electrical conduction.",
    "domainId": "cambridge.9702.2025-2027.physics",
    "curriculumRefs": [
      "9702.topic.9.3"
    ],
    "level": 2,
    "nodeType": "concept",
    "sourceRefs": [
      "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf"
    ],
    "version": 1,
    "status": "verified"
  }
],
  edges: [
  {
    "edgeId": "cambridge.9709.2026-2027.p1-functions-part-of-cambridge.9709.2026-2027.pure-mathematics-1",
    "fromConceptId": "cambridge.9709.2026-2027.p1-functions",
    "relation": "part_of",
    "toConceptId": "cambridge.9709.2026-2027.pure-mathematics-1",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  },
  {
    "edgeId": "cambridge.9709.2026-2027.p1-differentiation-part-of-cambridge.9709.2026-2027.pure-mathematics-1",
    "fromConceptId": "cambridge.9709.2026-2027.p1-differentiation",
    "relation": "part_of",
    "toConceptId": "cambridge.9709.2026-2027.pure-mathematics-1",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  },
  {
    "edgeId": "cambridge.9709.2026-2027.p1-integration-part-of-cambridge.9709.2026-2027.pure-mathematics-1",
    "fromConceptId": "cambridge.9709.2026-2027.p1-integration",
    "relation": "part_of",
    "toConceptId": "cambridge.9709.2026-2027.pure-mathematics-1",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  },
  {
    "edgeId": "cambridge.9702.2025-2027.equations-of-motion-part-of-cambridge.9702.2025-2027.kinematics",
    "fromConceptId": "cambridge.9702.2025-2027.equations-of-motion",
    "relation": "part_of",
    "toConceptId": "cambridge.9702.2025-2027.kinematics",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  },
  {
    "edgeId": "cambridge.9702.2025-2027.progressive-waves-part-of-cambridge.9702.2025-2027.waves",
    "fromConceptId": "cambridge.9702.2025-2027.progressive-waves",
    "relation": "part_of",
    "toConceptId": "cambridge.9702.2025-2027.waves",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  },
  {
    "edgeId": "cambridge.9702.2025-2027.transverse-longitudinal-part-of-cambridge.9702.2025-2027.waves",
    "fromConceptId": "cambridge.9702.2025-2027.transverse-longitudinal",
    "relation": "part_of",
    "toConceptId": "cambridge.9702.2025-2027.waves",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  },
  {
    "edgeId": "cambridge.9702.2025-2027.electric-current-part-of-cambridge.9702.2025-2027.electricity",
    "fromConceptId": "cambridge.9702.2025-2027.electric-current",
    "relation": "part_of",
    "toConceptId": "cambridge.9702.2025-2027.electricity",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  },
  {
    "edgeId": "cambridge.9702.2025-2027.potential-difference-power-part-of-cambridge.9702.2025-2027.electricity",
    "fromConceptId": "cambridge.9702.2025-2027.potential-difference-power",
    "relation": "part_of",
    "toConceptId": "cambridge.9702.2025-2027.electricity",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  },
  {
    "edgeId": "cambridge.9702.2025-2027.resistance-resistivity-part-of-cambridge.9702.2025-2027.electricity",
    "fromConceptId": "cambridge.9702.2025-2027.resistance-resistivity",
    "relation": "part_of",
    "toConceptId": "cambridge.9702.2025-2027.electricity",
    "sourceType": "official_curriculum",
    "sourceRef": "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
    "confidence": 1,
    "status": "verified",
    "version": 1
  }
],
};
