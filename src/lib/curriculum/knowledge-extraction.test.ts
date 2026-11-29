import { describe, expect, it } from "vitest";
import { extractCurriculumKnowledge } from "./knowledge-extraction";
import { buildCambridge9709Rows } from "./data/cambridge-9709";
import { buildCambridge9702Rows } from "./data/cambridge-9702";

const identity = {
  boardId: "example-board",
  qualificationId: "example-qualification",
  level: "o_level",
  syllabusId: "example-subject",
  syllabusVersion: "2026-2030",
  subjectId: "computer-science",
};

const provenance = {
  authority: "Example Authority",
  sourceDocument: "https://example.test/syllabus.pdf",
  sourceUrl: "https://example.test/syllabus.pdf",
  retrievedAt: "2026-09-09T00:00:00.000Z",
  mappingStatus: "pending" as const,
};

describe("extractCurriculumKnowledge", () => {
  it("extracts configured whole-syllabus layers without treating every numbered line as an objective", () => {
    const items = extractCurriculumKnowledge(
      `
TOPICS
Hardware and software; Algorithms; Databases

LEARNING OUTCOMES
Students can design and test solutions.

ASSESSMENT
Paper 1 is a written examination.

4.1 Demonstrate problem solving.
4.2 Evaluate solutions.
5.1 This is ordinary numbered content and must not become an objective.
`,
      identity,
      provenance,
      {
        sectionKinds: {
          topics: "topic",
          "learning outcomes": "learning_outcome",
          assessment: "assessment_requirement",
        },
        objectiveCodePattern: "^4\\.[1-2]$",
      },
    );

    expect(items.some((item) => item.kind === "topic")).toBe(true);
    expect(items.some((item) => item.kind === "learning_outcome")).toBe(true);
    expect(items.some((item) => item.kind === "assessment_requirement")).toBe(true);
    expect(items.filter((item) => item.kind === "objective").map((item) => item.code)).toEqual(["4.1", "4.2"]);
    expect(items.some((item) => item.code === "5.1")).toBe(false);
    expect(items.every((item) => item.status === "draft")).toBe(true);
  });
});


describe("Cambridge Physics 9702 numbered candidate outcomes", () => {
  it("extracts numbered statements under their official subtopic codes and keeps wrapped text together", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "1 Physical quantities and units",
        "1.1 Physical quantities",
        "Candidates should be able to:",
        "1 understand that all physical quantities consist of a numerical magnitude and a unit",
        "2 make reasonable estimates of physical quantities included within the syllabus",
        "1.2 SI units",
        "Candidates should be able to:",
        "1 recall the following SI base quantities and their units: mass (kg), length (m), time (s), current (A),",
        "temperature (K)",
        "2 express derived units as products or quotients of the SI base units",
        "Notes",
        "Use SI base units to check the homogeneity of physical equations",
        "2 Kinematics",
        "2.1 Equations of motion",
        "Candidates should be able to:",
        "1 define and use displacement, speed, velocity and acceleration",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9702",
        syllabusVersion: "2025-2027",
        subjectId: "physics",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-9702-2025-2027"),
    );

    const subtopics = items.filter((item) => item.metadata?.extraction !== "cambridge-numbered-candidate-outcome" && item.kind === "topic" && /^\d+\.\d+/.test(item.title));
    const outcomes = items.filter((item) => item.metadata?.extraction === "cambridge-numbered-candidate-outcome");
    expect(outcomes.map((item) => item.code)).toEqual(["1.1.1", "1.1.2", "1.2.1", "1.2.2", "2.1.1"]);
    expect(outcomes[2].content).toContain("temperature (K)");
    expect(outcomes.every((item) => item.parentId === subtopics.find((topic) => topic.title.match(/^(\\d+\\.\\d+)/)?.[1] === item.code?.split(".").slice(0, 2).join("."))?.id)).toBe(true);
    expect(outcomes.every((item) => item.status === "draft")).toBe(true);
  });
});

describe("Cambridge Biology 9700 2028–2030 extraction profile", () => {
  it("extracts all 19 numbered syllabus topics as draft topic records", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const headings = [
      "Cell structure",
      "Biological molecules",
      "Enzymes",
      "Cell membranes and transport",
      "The mitotic cell cycle",
      "Nucleic acids and protein synthesis",
      "Transport in plants",
      "Transport in mammals",
      "Gas exchange",
      "Infectious diseases",
      "Immunity",
      "Energy and respiration",
      "Photosynthesis",
      "Homeostasis",
      "Control and coordination",
      "Inheritance",
      "Selection and evolution",
      "Classification, biodiversity and conservation",
      "Genetic technology",
    ];
    const syllabusText = headings.map((heading, index) =>
      `${index + 1} ${heading}\nStudents should understand the key concepts and apply them.`
    ).join("\n\n");
    const items = extractCurriculumKnowledge(
      syllabusText,
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9700",
        syllabusVersion: "2028-2030",
        subjectId: "biology",
      },
      {
        authority: "Cambridge International Education",
        sourceDocument: "https://www.cambridgeinternational.org/Images/744622-2028-2030-syllabus.pdf",
        sourceUrl: "https://www.cambridgeinternational.org/Images/744622-2028-2030-syllabus.pdf",
        retrievedAt: "2026-11-03T00:00:00.000Z",
        mappingStatus: "pending",
      },
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );
    const topics = items.filter((item) => item.kind === "topic");
    expect(topics).toHaveLength(19);
    expect(topics.map((item) => item.title)).toEqual(headings.map((heading, index) => `${index + 1} ${heading}`));
    expect(topics.every((item) => item.status === "draft")).toBe(true);
    expect(topics.every((item) => item.identity.syllabusVersion === "2028-2030")).toBe(true);
  });

  it("does not promote numbered Biology syllabus content lines into objective records", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      "1 Cell structure\n1.1 Describe the structure of a typical prokaryotic cell.\n1.2 Explain the role of organelles.",
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9700",
        syllabusVersion: "2028-2030",
        subjectId: "biology",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );
    expect(items.some((item) => item.kind === "objective")).toBe(false);
  });

  it("preserves separate topic records when different topics share identical extracted text", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const headings = [
      "Cell structure", "Biological molecules", "Enzymes", "Cell membranes and transport",
      "The mitotic cell cycle", "Nucleic acids and protein synthesis", "Transport in plants",
      "Transport in mammals", "Gas exchange", "Infectious diseases", "Immunity",
      "Energy and respiration", "Photosynthesis", "Homeostasis", "Control and coordination",
      "Inheritance", "Selection and evolution", "Classification, biodiversity and conservation",
      "Genetic technology",
    ];
    const repeatedBody = "Students should understand the key concepts and apply them.";
    const items = extractCurriculumKnowledge(
      headings.map((heading, index) => `${index + 1} ${heading}\n${repeatedBody}`).join("\n\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9700",
        syllabusVersion: "2028-2030",
        subjectId: "biology",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );
    const topics = items.filter((item) => item.kind === "topic");
    expect(topics).toHaveLength(19);
    expect(new Set(topics.map((item) => item.title)).size).toBe(19);
    expect(new Set(topics.map((item) => item.metadata?.stableKey)).size).toBe(19);
  });

  it("retains topic headings as draft records when PDF extraction yields no body text", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      `1 Cell structure\n2 Biological molecules\n3 Enzymes`,
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9700",
        syllabusVersion: "2028-2030",
        subjectId: "biology",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );
    const topics = items.filter((item) => item.kind === "topic");
    expect(topics.map((item) => item.title)).toEqual([
      "1 Cell structure",
      "2 Biological molecules",
      "3 Enzymes",
    ]);
    expect(topics.every((item) => item.status === "draft")).toBe(true);
    expect(topics.every((item) => item.content.trim().length > 0)).toBe(true);
  });


  it("extracts Cambridge Biology subtopics and numbered learning outcomes with parent links", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "1 Cell structure",
        "Topic introduction text.",
        "1.1 The microscope in cell studies",
        "Learning outcomes",
        "Candidates should be able to:",
        "1 make temporary preparations of cellular material suitable for",
        "viewing with a light microscope",
        "2 draw cells from microscope slides and photomicrographs",
        "1.2 Cells as the basic units of living organisms",
        "Learning outcomes",
        "Candidates should be able to:",
        "1 recognise organelles and other cell structures found in eukaryotic cells",
        "• cell surface membrane",
        "• nucleus and nucleolus",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9700",
        syllabusVersion: "2028-2030",
        subjectId: "biology",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );

    const subtopics = items.filter((item) => item.metadata?.extraction === "cambridge-subtopic");
    const outcomes = items.filter((item) => item.kind === "learning_outcome");
    expect(subtopics.map((item) => item.code)).toEqual(["1.1", "1.2"]);
    expect(outcomes.map((item) => item.code)).toEqual(["1.1.1", "1.1.2", "1.2.1"]);
    expect(outcomes[0].content).toContain("viewing with a light microscope");
    expect(outcomes[2].content).toContain("cell surface membrane");
    expect(outcomes.every((item) => item.parentId === subtopics.find((parent) => parent.code === item.code?.split(".").slice(0, 2).join("."))?.id)).toBe(true);
    expect(subtopics.every((item) => item.parentId)).toBe(true);
    expect([...subtopics, ...outcomes].every((item) => item.status === "draft")).toBe(true);
  });
  it("extracts Paper 3 and Paper 5 practical assessment requirements separately", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "5 Practical assessment",
        "Paper 3 – Advanced Practical Skills",
        "Paper 3 consists of two or three questions, totalling 40 marks.",
        "manipulation, measurement and observation",
        "presentation of data and observations",
        "decisions relating to measurements and observations",
        "collection of data and observations",
        "Paper 5",
        "Paper 5 is a timetabled, written paper.",
        "planning, analysis, conclusions and evaluation",
        "defining the problem",
        "methods",
        "dealing with data",
        "Safety in the laboratory",
        "Responsibility for safety matters rests with centres.",
      ].join("\n"),
      { boardId: "cambridge", qualificationId: "cambridge-as-a-level", level: "as_a_level", syllabusId: "cambridge-9700", syllabusVersion: "2028-2030", subjectId: "biology" },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );
    const practical = items.filter((item) => item.metadata?.extraction === "cambridge-practical-assessment");
    expect(practical.map((item) => item.code)).toEqual(["P3", "P5"]);
    expect(practical[0].content).toContain("manipulation, measurement and observation");
    expect(practical[1].content).toContain("planning, analysis, conclusions and evaluation");
    expect(practical[0].content).not.toContain("Paper 5 is");
    expect(practical.every((item) => item.kind === "assessment_requirement" && item.status === "draft")).toBe(true);
    const skills = items.filter((item) => item.metadata?.extraction === "cambridge-practical-skill");
    expect(skills.map((item) => item.code)).toEqual([
      "P3-manipulation-measurement-and-observation",
      "P3-decisions-relating-to-measurements-and-observations",
      "P3-collection-of-data-and-observations",
      "P3-presentation-of-data-and-observations",
      "P5-planning",
      "P5-defining-the-problem",
      "P5-methods",
      "P5-analysis-conclusions-and-evaluation",
      "P5-dealing-with-data",
      "P5-conclusions",
      "P5-evaluation",
    ]);
    expect(skills.every((item) => item.kind === "skill" && item.status === "draft")).toBe(true);
    expect(skills.every((item) => item.parentId === practical.find((paper) => paper.code === item.code?.slice(0, 2))?.id)).toBe(true);
  });
  it("joins wrapped Cambridge Biology subtopic headings and ignores continued repeats", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "1 Cell structure",
        "1.1 The microscope in cell",
        "studies",
        "1.1 The microscope in cell studies (continued)",
        "Learning outcomes",
        "Candidates should be able to:",
        "1 use a light microscope",
      ].join("\n"),
      { boardId: "cambridge", qualificationId: "cambridge-as-a-level", level: "as_a_level", syllabusId: "cambridge-9700", syllabusVersion: "2028-2030", subjectId: "biology" },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );
    const subtopics = items.filter((item) => item.metadata?.extraction === "cambridge-subtopic");
    expect(subtopics).toHaveLength(1);
    expect(subtopics[0].title).toBe("The microscope in cell studies");
    expect(items.filter((item) => item.kind === "learning_outcome").map((item) => item.code)).toEqual(["1.1.1"]);
  });
});

describe("Cambridge Biology curriculum stage metadata", () => {
  it("tags topics, subtopics and learning outcomes as AS core or A Level extension", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "1 Cell structure",
        "1.1 The microscope in cell studies",
        "Learning outcomes",
        "Candidates should be able to:",
        "1 use a light microscope",
        "12 Energy and respiration",
        "12.1 Respiration",
        "Learning outcomes",
        "Candidates should be able to:",
        "1 explain the role of ATP",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9700",
        syllabusVersion: "2028-2030",
        subjectId: "biology",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );

    const stageOf = (item: (typeof items)[number]) => item.metadata?.curriculumStage;
    expect(items.find((item) => item.kind === "topic" && item.title.startsWith("1 ")) && stageOf(items.find((item) => item.kind === "topic" && item.title.startsWith("1 "))!)).toBe("as_level_core");
    expect(items.find((item) => item.kind === "topic" && item.title.startsWith("12 ")) && stageOf(items.find((item) => item.kind === "topic" && item.title.startsWith("12 "))!)).toBe("a_level_extension");

    const subtopics = items.filter((item) => item.metadata?.extraction === "cambridge-subtopic");
    const outcomes = items.filter((item) => item.kind === "learning_outcome");
    expect(subtopics.map(stageOf)).toEqual(["as_level_core", "a_level_extension"]);
    expect(outcomes.map(stageOf)).toEqual(["as_level_core", "a_level_extension"]);
  });
});


describe("Cambridge Biology practical extraction detail", () => {
  it("preserves the practical overview and links Paper 3 and Paper 5 beneath it", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "5 Practical assessment",
        "At least 20% of course time should be practical work.",
        "Practical work develops investigative skills and supports biological understanding.",
        "Paper 3 – Advanced Practical Skills",
        "Paper 3 consists of two or three questions, totalling 40 marks.",
        "manipulation, measurement and observation",
        "Paper 5",
        "Paper 5 is a timetabled written paper.",
        "planning, analysis, conclusions and evaluation",
      ].join("\n"),
      { boardId: "cambridge", qualificationId: "cambridge-as-a-level", level: "as_a_level", syllabusId: "cambridge-9700", syllabusVersion: "2028-2030", subjectId: "biology" },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );
    const overview = items.find((item) => item.metadata?.extraction === "cambridge-practical-assessment-overview");
    const papers = items.filter((item) => item.metadata?.extraction === "cambridge-practical-assessment");
    expect(overview?.kind).toBe("practical_activity");
    expect(overview?.code).toBe("PRACTICAL-OVERVIEW");
    expect(overview?.content).toContain("At least 20% of course time");
    expect(papers.map((item) => item.code)).toEqual(["P3", "P5"]);
    expect(papers.every((item) => item.parentId === overview?.id)).toBe(true);
    expect(overview?.status).toBe("draft");
    expect(papers.every((item) => item.status === "draft")).toBe(true);
  });

  it("extracts detailed Paper 3 and Paper 5 skill expectations as unpublished draft records", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "5 Practical assessment",
        "Overview of practical assessment.",
        "Paper 3 – Advanced Practical Skills",
        "Paper 3 practical assessment.",
        "Paper 5",
        "Paper 5 practical assessment.",
        "# Expectations for each skill (Paper 3)",
        "## Decisions relating to measurements and observations",
        "- identify the independent variable and dependent variable",
        "- decide the number of different values (a minimum of five)",
        "## Collection of data and observations",
        "- follow instructions to collect results",
        "## Recording data and observations",
        "- record raw and calculated results in an appropriate table",
        "  - descriptive headings, including required units",
        "# Expectations for each skill (Paper 5)",
        "### Defining the problem",
        "- state a relevant prediction and link this to an underlying hypothesis",
        "### Methods",
        "- describe how to vary the independent variable",
        "- prepare a simple risk assessment of their plans",
      ].join("\n"),
      { boardId: "cambridge", qualificationId: "cambridge-as-a-level", level: "as_a_level", syllabusId: "cambridge-9700", syllabusVersion: "2028-2030", subjectId: "biology" },
      provenance,
      getCurriculumExtractionProfile("cambridge-as-a-level-biology-9700-2028-2030"),
    );
    const papers = items.filter((item) => item.metadata?.extraction === "cambridge-practical-assessment");
    const expectations = items.filter((item) => item.metadata?.extraction === "cambridge-practical-skill-expectation");
    expect(expectations).toHaveLength(7);
    expect(expectations.some((item) => item.content.includes("minimum of five"))).toBe(true);
    expect(expectations.some((item) => item.content.includes("descriptive headings"))).toBe(true);
    expect(expectations.every((item) => item.kind === "skill" && item.status === "draft")).toBe(true);
    expect(expectations.every((item) => item.parentId === papers.find((paper) => paper.code === item.metadata?.paper)?.id)).toBe(true);
  });
});


describe("Cambridge Economics 9708 2026–2028 extraction profile", () => {
  it("extracts three-part numbered syllabus statements without misclassifying topic headings", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "1 Basic economic ideas and resource allocation (AS Level)",
        "1.1 Scarcity, choice and opportunity cost",
        "1.1.1 fundamental economic problem of scarcity",
        "1.1.2 need to make choices at all levels (individuals, firms, governments)",
        "1.2 Economic methodology",
        "1.2.1 economics as a social science",
        "7.1 Utility",
        "7.1.1 definition and calculation of total utility and marginal utility",
        "11.6 Globalisation",
        "11.6.1 causes and consequences of globalisation",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "9708",
        syllabusVersion: "2026-2028",
        subjectId: "economics",
      },
      {
        ...provenance,
        authority: "Cambridge International Education",
        sourceDocument: "https://www.cambridgeinternational.org/Images/697423-2026-2028-syllabus.pdf",
        sourceUrl: "https://www.cambridgeinternational.org/Images/697423-2026-2028-syllabus.pdf",
      },
      getCurriculumExtractionProfile("cambridge-9708-2026-2028"),
    );

    const objectives = items.filter((item) => item.kind === "objective");
    expect(objectives.map((item) => item.code)).toEqual(["1.1.1", "1.1.2", "1.2.1", "7.1.1", "11.6.1"]);
    expect(objectives.every((item) => item.status === "draft")).toBe(true);
    expect(objectives.find((item) => item.code === "1.1.2")?.content).toContain("individuals, firms, governments");
    expect(items.some((item) => item.code === "1.1")).toBe(false);
    expect(items.some((item) => item.code === "7.1")).toBe(false);
  });
});


describe("Cambridge Business 9609 and Geography 9696 extraction profiles", () => {
  it("keeps Business numbered syllabus statements version-bound and in draft", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "1 Business and its environment",
        "1.1 Enterprise",
        "1.1.1 the role of the entrepreneur",
        "1.1.2 the characteristics of successful entrepreneurs",
        "2 Human resource management",
        "2.1 Human resource management",
        "2.1.1 the purpose of human resource management",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "9609",
        syllabusVersion: "2026-2028",
        subjectId: "business-studies",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-9609-2026-2028"),
    );
    const objectives = items.filter((item) => item.kind === "objective");
    expect(objectives.map((item) => item.code)).toEqual(["1.1.1", "1.1.2", "2.1.1"]);
    expect(objectives.every((item) => item.status === "draft")).toBe(true);
  });

  it("extracts Geography content statements and preserves skill-layer evidence", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "Geographical skills",
        "An understanding of the nature and use of different types of geographical information.",
        "Topic 1 Hydrology, river processes and hazards",
        "1.1 The drainage basin system",
        "1.1.1 The concept of the drainage basin as an open system",
        "1.1.2 Movement of water through the drainage system",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "9696",
        syllabusVersion: "2027-2029",
        subjectId: "geography",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-9696-2027-2029"),
    );
    expect(items.filter((item) => item.kind === "objective").map((item) => item.code)).toEqual(["1.1.1", "1.1.2"]);
    expect(items.some((item) => item.kind === "skill" && item.content.includes("geographical information"))).toBe(true);
    expect(items.every((item) => item.status === "draft")).toBe(true);
  });
});


describe("Cambridge Computer Science 9618 2027–2029 extraction profile", () => {
  it("preserves numbered topic hierarchy, outcome blocks and guidance as separate draft layers", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "3 Subject content",
        "AS content",
        "1 Information representation",
        "1.1 Data Representation",
        "Candidates should be able to:",
        "Show understanding of binary magnitudes and the difference between binary prefixes and decimal prefixes",
        "Notes and guidance",
        "Understand the difference between and use kibi and kilo",
        "1.2 Multimedia – Graphics, Sound",
        "Candidates should be able to:",
        "Show understanding of how data for a bitmapped image are encoded",
        "Notes and guidance",
        "Use the terms pixel, file header and image resolution",
        "A Level content",
        "13 Data Representation",
        "13.1 User-defined data types",
        "Candidates should be able to:",
        "Show understanding of user-defined data types",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "a_level",
        syllabusId: "cambridge-9618",
        syllabusVersion: "2027-2029",
        subjectId: "computer-science",
      },
      {
        ...provenance,
        authority: "Cambridge International Education",
        sourceDocument: "https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf",
        sourceUrl: "https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf",
      },
      getCurriculumExtractionProfile("cambridge-9618-2027-2029"),
    );

    const topics = items.filter((item) => item.kind === "topic");
    const outcomes = items.filter((item) => item.kind === "learning_outcome");
    const guidance = items.filter((item) => item.kind === "guidance");
    const informationRepresentation = topics.find((item) => item.title.startsWith("1 Information representation"));
    const dataRepresentation = topics.find((item) => item.title.startsWith("1.1 Data Representation"));
    const multimedia = topics.find((item) => item.title.startsWith("1.2 Multimedia"));
    const userDefinedTypes = topics.find((item) => item.title.startsWith("13.1 User-defined data types"));
    expect(informationRepresentation).toBeDefined();
    expect(dataRepresentation?.parentId).toBe(informationRepresentation?.id);
    expect(multimedia?.parentId).toBe(informationRepresentation?.id);
    expect(userDefinedTypes).toBeDefined();
    expect(outcomes).toHaveLength(3);
    expect(outcomes[0].content).toContain("binary magnitudes");
    expect(guidance.some((item) => item.content.includes("kibi and kilo"))).toBe(true);
    expect(items.every((item) => item.status === "draft")).toBe(true);
  });
});


describe("Cambridge Mathematics 9709 2026–2027 extraction profile", () => {
  it("preserves component-to-topic hierarchy without inventing objective codes", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "1 Pure Mathematics 1",
        "1.1 Quadratics",
        "Candidates should be able to:",
        "• solve quadratic equations.",
        "• use the discriminant to determine the nature of the roots.",
        "Notes and examples",
        "For example, solve a quadratic equation by factorisation.",
        "1.2 Functions",
        "Candidates should be able to:",
        "• find inverse functions.",
        "Notes and examples",
        "Graphical examples may be used.",
        "4 Mechanics",
        "4.1 Forces and equilibrium",
        "Candidates should be able to:",
        "• resolve forces into components.",
        "Notes and examples",
        "A diagram may be useful.",
        "6 Probability & Statistics 2",
        "6.5 Hypothesis tests",
        "Candidates should be able to:",
        "• carry out a hypothesis test.",
        "Notes and examples",
        "Interpret the result in context.",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9709",
        syllabusVersion: "2026-2027",
        subjectId: "mathematics",
      },
      {
        authority: "Cambridge International Education",
        sourceDocument: "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf",
        sourceUrl: "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf",
        retrievedAt: "2026-11-29T00:00:00.000Z",
        mappingStatus: "pending",
      },
      getCurriculumExtractionProfile("cambridge-9709-2026-2027"),
    );

    const topics = items.filter((item) => item.kind === "topic");
    const pure1 = topics.find((item) => item.title === "1 Pure Mathematics 1");
    const quadratics = topics.find((item) => item.title === "1.1 Quadratics");
    const functions = topics.find((item) => item.title === "1.2 Functions");
    const mechanics = topics.find((item) => item.title === "4 Mechanics");
    const forces = topics.find((item) => item.title === "4.1 Forces and equilibrium");
    const statistics2 = topics.find((item) => item.title === "6 Probability & Statistics 2");
    const hypothesisTests = topics.find((item) => item.title === "6.5 Hypothesis tests");

    expect(topics).toHaveLength(7);
    expect(quadratics?.parentId).toBe(pure1?.id);
    expect(functions?.parentId).toBe(pure1?.id);
    expect(forces?.parentId).toBe(mechanics?.id);
    expect(hypothesisTests?.parentId).toBe(statistics2?.id);
    expect(items.some((item) => item.kind === "objective")).toBe(false);
    expect(topics.every((item) => item.status === "draft")).toBe(true);
    const outcomes = items.filter((item) => item.kind === "learning_outcome");
    expect(outcomes.map((item) => item.code)).toEqual(["1.1.1", "1.1.2", "1.2.1", "4.1.1", "6.5.1"]);
    expect(outcomes[0].parentId).toBe(quadratics?.id);
    expect(outcomes[1].parentId).toBe(quadratics?.id);
    expect(outcomes[2].parentId).toBe(functions?.id);
    expect(outcomes[3].parentId).toBe(forces?.id);
    expect(outcomes[4].parentId).toBe(hypothesisTests?.id);
    expect(outcomes.every((item) => item.status === "draft")).toBe(true);
    expect(outcomes.some((item) => item.content.includes("For example"))).toBe(false);
  });

  it("recognizes curly apostrophes in official 9709 topic headings", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "4 Mechanics",
        "4.4 Newton’s laws of motion",
        "Candidates should be able to:",
        "• apply Newton’s laws of motion.",
        "Notes and examples",
        "Examples may involve friction.",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9709",
        syllabusVersion: "2026-2027",
        subjectId: "mathematics",
      },
      provenance,
      getCurriculumExtractionProfile("cambridge-9709-2026-2027"),
    );
    const component = items.find((item) => item.title === "4 Mechanics");
    const topic = items.find((item) => item.title === "4.4 Newton’s laws of motion");
    const outcome = items.find((item) => item.kind === "learning_outcome");
    expect(topic?.parentId).toBe(component?.id);
    expect(outcome?.code).toBe("4.4.1");
    expect(outcome?.parentId).toBe(topic?.id);
  });

  it("reconstructs all 153 official 9709 learning outcomes under their 38 topics", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const rows = buildCambridge9709Rows();
    const components = rows.filter((row) => row.parent_key === null);
    const lines: string[] = [];

    for (const component of components) {
      lines.push(`${component.objective_key} ${component.title}`);
      const componentRows = rows.filter((row) => row.parent_key === component.objective_key);
      const topicKeys = [...new Set(componentRows.map((row) => row.topic).filter((key): key is string => Boolean(key)))];
      for (const topicKey of topicKeys) {
        const topicRows = componentRows.filter((row) => row.topic === topicKey);
        lines.push(`${topicKey} ${topicRows[0].title}`, "Candidates should be able to:");
        for (const outcome of topicRows) lines.push(`• ${outcome.description}`);
        lines.push("Notes and examples", "This guidance must remain separate from learning outcomes.");
      }
    }

    const items = extractCurriculumKnowledge(
      lines.join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9709",
        syllabusVersion: "2026-2027",
        subjectId: "mathematics",
      },
      {
        authority: "Cambridge International Education",
        sourceDocument: "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf",
        sourceUrl: "https://www.cambridgeinternational.org/Images/697427-2026-2027-syllabus.pdf",
        retrievedAt: "2026-11-29T00:00:00.000Z",
        mappingStatus: "pending",
      },
      getCurriculumExtractionProfile("cambridge-9709-2026-2027"),
    );

    const topics = items.filter((item) => item.kind === "topic");
    const outcomes = items.filter((item) => item.kind === "learning_outcome");
    const expectedCodes = rows.filter((row) => row.parent_key !== null).map((row) => row.objective_key);
    expect(topics).toHaveLength(44);
    expect(outcomes).toHaveLength(153);
    expect(outcomes.map((item) => item.code)).toEqual(expectedCodes);
    expect(outcomes.every((item) => item.status === "draft")).toBe(true);
    expect(outcomes.every((item) => item.parentId && topics.some((topic) => topic.id === item.parentId))).toBe(true);
    const componentByCode = new Map(
      topics
        .filter((topic) => /^\d{1,2}\s+/.test(topic.title))
        .map((topic) => [topic.title.match(/^(\d{1,2})\s+/)![1], topic]),
    );
    const syllabusTopics = topics.filter((topic) => /^\d{1,2}\.\d{1,2}\s+/.test(topic.title));
    expect(syllabusTopics).toHaveLength(38);
    expect(syllabusTopics.every((topic) => topic.parentId === componentByCode.get(topic.title.match(/^(\d{1,2})\./)![1])?.id)).toBe(true);
    expect(outcomes.every((item) => item.parentId === syllabusTopics.find((topic) => topic.title.startsWith(item.code!.split(".").slice(0, 2).join(".") + " "))?.id)).toBe(true);
    expect(outcomes.every((item) => !item.content.includes("This guidance must remain separate"))).toBe(true);
    expect(items.some((item) => item.kind === "objective")).toBe(false);
  });

});

describe("Cambridge Physics 9702 canonical extraction profile", () => {
  it("extracts numbered subtopics and bullet learning outcomes from the canonical PDF identity", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const items = extractCurriculumKnowledge(
      [
        "1 Physical quantities and units",
        "1.1 Physical quantities",
        "Candidates should be able to:",
        "• use SI base quantities and their units.",
        "Notes and guidance",
        "1.2 SI units",
        "Candidates should be able to:",
        "• use the SI base units.",
        "Notes and guidance",
      ].join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9702",
        syllabusVersion: "2025-2027",
        subjectId: "physics",
      },
      {
        authority: "Cambridge International Education",
        sourceDocument: "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
        sourceUrl: "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
        retrievedAt: "2026-11-29T00:00:00.000Z",
        mappingStatus: "pending",
      },
      getCurriculumExtractionProfile("cambridge-9702-2025-2027"),
    );

    const topics = items.filter((item) => item.kind === "topic");
    const outcomes = items.filter((item) => item.kind === "learning_outcome");
    const component = topics.find((item) => item.title === "1 Physical quantities and units");
    const quantities = topics.find((item) => item.title === "1.1 Physical quantities");
    const siUnits = topics.find((item) => item.title === "1.2 SI units");
    expect(topics).toHaveLength(3);
    expect(quantities?.parentId).toBe(component?.id);
    expect(siUnits?.parentId).toBe(component?.id);
    expect(outcomes.map((item) => item.code)).toEqual(["1.1.1", "1.2.1"]);
    expect(outcomes[0].parentId).toBe(quantities?.id);
    expect(outcomes[1].parentId).toBe(siUnits?.id);
    expect(outcomes.every((item) => item.status === "draft")).toBe(true);
  });
  it("reconstructs all 300 official 9702 learning outcomes beneath 76 subtopics", async () => {
    const { getCurriculumExtractionProfile } = await import("./extraction-profiles");
    const rows = buildCambridge9702Rows();
    const components = rows.filter((row) => row.parent_key === null);
    const lines: string[] = [];

    for (const component of components) {
      lines.push(`${component.objective_key} ${component.title}`);
      const componentRows = rows.filter((row) => row.parent_key === component.objective_key);
      const topicKeys = [...new Set(componentRows.map((row) => row.topic).filter((key): key is string => Boolean(key)))];
      for (const topicKey of topicKeys) {
        const topicRows = componentRows.filter((row) => row.topic === topicKey);
        lines.push(`${topicKey} ${topicRows[0].title}`, "Candidates should be able to:");
        for (const outcome of topicRows) lines.push(`• ${outcome.description}`);
        lines.push("Notes and guidance", "This guidance must remain separate from learning outcomes.");
      }
    }

    const items = extractCurriculumKnowledge(
      lines.join("\n"),
      {
        boardId: "cambridge",
        qualificationId: "cambridge-as-a-level",
        level: "as_a_level",
        syllabusId: "cambridge-9702",
        syllabusVersion: "2025-2027",
        subjectId: "physics",
      },
      {
        authority: "Cambridge International Education",
        sourceDocument: "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
        sourceUrl: "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
        retrievedAt: "2026-11-29T00:00:00.000Z",
        mappingStatus: "pending",
      },
      getCurriculumExtractionProfile("cambridge-9702-2025-2027"),
    );

    const topics = items.filter((item) => item.kind === "topic");
    const outcomes = items.filter((item) => item.kind === "learning_outcome");
    const expectedCodes = rows.filter((row) => row.parent_key !== null).map((row) => row.objective_key);
    expect(topics).toHaveLength(101);
    expect(outcomes).toHaveLength(300);
    expect(outcomes.map((item) => item.code)).toEqual(expectedCodes);
    expect(outcomes.every((item) => item.status === "draft")).toBe(true);
    expect(outcomes.every((item) => item.parentId && topics.some((topic) => topic.id === item.parentId))).toBe(true);
    expect(outcomes.every((item) => !item.content.includes("This guidance must remain separate"))).toBe(true);
    expect(items.some((item) => item.kind === "objective")).toBe(false);
  });

});

