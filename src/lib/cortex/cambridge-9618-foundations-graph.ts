import type { CortexKnowledgeGraph } from "./knowledge-graph";

/**
 * Small Cambridge 9618 slice independently anchored to the official 2027-2029
 * syllabus headings/pages. "part_of" denotes syllabus organization only.
 * No prerequisite claims are encoded in this slice.
 */
export const CAMBRIDGE_9618_FOUNDATIONS_GRAPH: CortexKnowledgeGraph = {
  graphId: "cambridge-9618-foundations-2027-2029",
  version: 1,
  nodes: [
    { conceptId:"cambridge.9618.2027-2029.as-content", label:"AS syllabus content", domainId:"cambridge.9618", curriculumRefs:["9618:2027-2029"], level:1,nodeType:"concept",sourceRefs:["https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf"],version:1,status:"verified"},
    { conceptId:"cambridge.9618.2027-2029.data-representation", label:"Data representation",domainId:"cambridge.9618",curriculumRefs:["9618:1"],level:2,nodeType:"concept",sourceRefs:["https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf#page=14"],version:1,status:"verified"},
    { conceptId:"cambridge.9618.2027-2029.binary-number-systems",label:"Binary, denary, hexadecimal and integer representations",domainId:"cambridge.9618",curriculumRefs:["9618:1.1"],level:3,nodeType:"concept",sourceRefs:["https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf#page=14"],version:1,status:"verified"},
    { conceptId:"cambridge.9618.2027-2029.character-representation",label:"Character representation: ASCII and Unicode",domainId:"cambridge.9618",curriculumRefs:["9618:1.1"],level:3,nodeType:"concept",sourceRefs:["https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf#page=14"],version:1,status:"verified"},
    { conceptId:"cambridge.9618.2027-2029.hardware",label:"Hardware",domainId:"cambridge.9618",curriculumRefs:["9618:3"],level:2,nodeType:"concept",sourceRefs:["https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf"],version:1,status:"verified"},
    { conceptId:"cambridge.9618.2027-2029.cpu-architecture",label:"CPU architecture and registers",domainId:"cambridge.9618",curriculumRefs:["9618:4.1"],level:3,nodeType:"concept",sourceRefs:["https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf#page=17"],version:1,status:"verified"},
    { conceptId:"cambridge.9618.2027-2029.fde-cycle",label:"Fetch-execute cycle and register transfer",domainId:"cambridge.9618",curriculumRefs:["9618:4.1"],level:3,nodeType:"skill",sourceRefs:["https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf#page=17"],version:1,status:"verified"},
    { conceptId:"cambridge.9618.2027-2029.problem-solving-programming",label:"Fundamental problem-solving and programming",domainId:"cambridge.9618",curriculumRefs:["9618:9-12"],level:2,nodeType:"concept",sourceRefs:["https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf#page=11"],version:1,status:"verified"}
  ],
  edges:[
    {edgeId:"9618-datarep-as",fromConceptId:"cambridge.9618.2027-2029.data-representation",relation:"part_of",toConceptId:"cambridge.9618.2027-2029.as-content",sourceType:"official_curriculum",sourceRef:"9618 syllabus p14",confidence:1,status:"verified",version:1},
    {edgeId:"9618-binary-datarep",fromConceptId:"cambridge.9618.2027-2029.binary-number-systems",relation:"part_of",toConceptId:"cambridge.9618.2027-2029.data-representation",sourceType:"official_curriculum",sourceRef:"9618 syllabus p14 section 1.1",confidence:1,status:"verified",version:1},
    {edgeId:"9618-character-datarep",fromConceptId:"cambridge.9618.2027-2029.character-representation",relation:"part_of",toConceptId:"cambridge.9618.2027-2029.data-representation",sourceType:"official_curriculum",sourceRef:"9618 syllabus p14 section 1.1",confidence:1,status:"verified",version:1},
    {edgeId:"9618-hardware-as",fromConceptId:"cambridge.9618.2027-2029.hardware",relation:"part_of",toConceptId:"cambridge.9618.2027-2029.as-content",sourceType:"official_curriculum",sourceRef:"9618 syllabus content overview",confidence:1,status:"verified",version:1},
    {edgeId:"9618-cpu-hardware",fromConceptId:"cambridge.9618.2027-2029.cpu-architecture",relation:"part_of",toConceptId:"cambridge.9618.2027-2029.hardware",sourceType:"official_curriculum",sourceRef:"9618 syllabus section 4.1",confidence:1,status:"verified",version:1},
    {edgeId:"9618-fde-cpu",fromConceptId:"cambridge.9618.2027-2029.fde-cycle",relation:"part_of",toConceptId:"cambridge.9618.2027-2029.cpu-architecture",sourceType:"official_curriculum",sourceRef:"9618 syllabus section 4.1",confidence:1,status:"verified",version:1},
    {edgeId:"9618-program-as",fromConceptId:"cambridge.9618.2027-2029.problem-solving-programming",relation:"part_of",toConceptId:"cambridge.9618.2027-2029.as-content",sourceType:"official_curriculum",sourceRef:"9618 syllabus assessment overview p11",confidence:1,status:"verified",version:1}
  ]
};
