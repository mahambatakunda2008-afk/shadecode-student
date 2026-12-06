import { describe, expect, it } from "vitest";

import { ingestExtractedCurriculum } from "./ingestion";

describe("section-aware curriculum ingestion", () => {
  it("splits numbered syllabus sections and retains printed-page provenance", () => {
    const rawText = [
      "-- 14 of 49 --",
      "15 www.cambridgeinternational.org/alevel",
      "Cambridge International AS & A Level Computer Science syllabus",
      "1.2 Multimedia",
      "Notes and guidance",
      "Graphics",
      "Candidates should be able to:",
      "Explain bitmap image encoding.",
      "1.3 Compression",
      "Explain lossy and lossless compression.",
      "-- 15 of 49 --",
      "16 www.cambridgeinternational.org/alevel",
      "2.1 Networks including the internet",
      "Explain network topologies.",
    ].join("\n");

    const result = ingestExtractedCurriculum(
      {
        authority: "Cambridge International",
        sourceUrl: "https://example.org/syllabus.pdf",
      },
      rawText,
      { pageCount: 49 },
    );

    const multimedia = result.knowledge.find((item) => item.provenance.sourceSection === "1.2");
    const compression = result.knowledge.find((item) => item.provenance.sourceSection === "1.3");
    const networks = result.knowledge.find((item) => item.provenance.sourceSection === "2.1");

    expect(multimedia).toBeDefined();
    expect(multimedia?.provenance.sourcePage).toBe(15);
    expect(multimedia?.metadata.pdfPage).toBe(14);
    expect(multimedia?.metadata.extractionGranularity).toBe("numbered_syllabus_section");
    expect(multimedia?.kind).toBe("content_scope");
    expect(multimedia?.topicKey).toBe("1.2");
    expect(multimedia?.content).toContain("Explain bitmap image encoding.");
    expect(compression?.provenance.sourcePage).toBe(15);
    expect(compression?.content).toContain("lossy and lossless");
    expect(networks?.provenance.sourcePage).toBe(16);
    expect(networks?.content).toContain("network topologies");
    expect(result.knowledge.some((item) => item.knowledgeKey === "topic:page-14")).toBe(false);
  });

  it("keeps page-level fallback chunks when no numbered section heading exists", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      ["-- 1 of 1 --", "General information without a numbered section heading."].join("\n"),
      { pageCount: 1 },
    );

    expect(result.knowledge).toHaveLength(1);
    expect(result.knowledge[0].metadata.extractionGranularity).toBe("page_fallback");
    expect(result.knowledge[0].provenance.pdfPage).toBe(1);
    expect(result.knowledge[0].provenance.sourcePage).toBeUndefined();
  });

  it("creates separate chunks for a section continued across pages", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      [
        "-- 15 of 49 --",
        "16 www.cambridgeinternational.org/alevel",
        "2.1 Networks including the internet",
        "Describe a local area network.",
        "-- 16 of 49 --",
        "17 www.cambridgeinternational.org/alevel",
        "2.1 Networks including the internet continued",
        "Explain IP addressing.",
      ].join("\n"),
      { pageCount: 49 },
    );

    const chunks = result.knowledge.filter((item) => item.provenance.sourceSection === "2.1");
    expect(chunks).toHaveLength(2);
    expect(chunks.map((item) => item.provenance.sourcePage)).toEqual([16, 17]);
    expect(chunks[0].content).toContain("local area network");
    expect(chunks[1].content).toContain("IP addressing");
    expect(chunks[0].knowledgeKey).not.toBe(chunks[1].knowledgeKey);
  });

  it("keeps an unheaded subject-content continuation attached to the preceding section", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      [
        "-- 19 of 49 --",
        "20 www.cambridgeinternational.org/alevel",
        "4.2 Assembly Language",
        "Explain the relationship between assembly language and machine code.",
        "-- 20 of 49 --",
        "21 www.cambridgeinternational.org/alevel",
        "Cambridge International AS & A Level Computer Science syllabus. Subject content",
        "The following table is an example of an instruction set:",
        "LDM #n Immediate addressing.",
        "-- 21 of 49 --",
        "22 www.cambridgeinternational.org/alevel",
        "Details of the assessment",
        "Candidates answer all questions.",
      ].join("\n"),
      { pageCount: 49 },
    );

    const continuation = result.knowledge.find((item) =>
      item.provenance.sourceSection === "4.2" && item.provenance.pdfPage === 20
    );
    expect(continuation).toBeDefined();
    expect(continuation?.knowledgeKey).toBe("content_scope:section-4.2-page-20");
    expect(continuation?.content).toContain("LDM #n");
    expect(result.knowledge.some((item) => item.knowledgeKey === "content_scope:page-20")).toBe(false);
    expect(result.knowledge.some((item) => item.metadata.pdfPage === 21 && item.metadata.extractionGranularity === "page_fallback" && item.provenance.sourceSection === undefined)).toBe(true);
  });

  it("does not classify teacher-support references to past papers as a paper component", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      [
        "-- 5 of 49 --",
        "6 www.cambridgeinternational.org/alevel",
        "Why choose this syllabus?",
        "Supporting teachers",
        "We provide specimen question papers and mark schemes.",
        "Past papers and mark schemes are available to teachers.",
      ].join("\n"),
      { pageCount: 49 },
    );

    expect(result.knowledge).toHaveLength(1);
    expect(result.knowledge[0].kind).toBe("guidance");
    expect(result.knowledge[0].knowledgeKey).toBe("guidance:page-5");
  });

  it("classifies assessment route tables as assessment requirements, not paper components", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      [
        "-- 10 of 49 --",
        "11 www.cambridgeinternational.org/alevel",
        "Syllabus overview",
        "There are three routes for Cambridge International AS & A Level Computer Science:",
        "Route Paper 1 Paper 2 Paper 3 Paper 4",
        "1 AS Level only yes yes no no",
      ].join("\n"),
      { pageCount: 49 },
    );

    expect(result.knowledge).toHaveLength(1);
    expect(result.knowledge[0].kind).toBe("assessment_requirement");
  });

  it("classifies command-word reference pages as terminology, not subject content", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      [
        "-- 40 of 49 --",
        "41 www.cambridgeinternational.org/alevel",
        "Details of the assessment",
        "Command Word What it means",
        "State express in clear terms",
        "Suggest apply knowledge and understanding to situations.",
      ].join("\n"),
      { pageCount: 49 },
    );

    expect(result.knowledge).toHaveLength(1);
    expect(result.knowledge[0].kind).toBe("terminology");
    expect(result.knowledge[0].knowledgeKey).toBe("terminology:page-40");
    expect(result.knowledge[0].metadata.extractionGranularity).toBe("page_fallback");
  });

  it("classifies overview, course-benefit, prerequisite and grade-use pages by purpose", () => {
    const pages = [
      ["-- 10 of 49 --", "11 www.cambridgeinternational.org/alevel", "Syllabus overview", "Assessment overview", "At AS Level candidates take papers 1 and 2.", "Paper 4 Practical 2 hours 30 minutes."],
      ["-- 3 of 49 --", "4 www.cambridgeinternational.org/alevel", "Why choose this syllabus?", "Key benefits", "Computer Science encourages learners to apply practical programming solutions."],
      ["-- 7 of 49 --", "8 www.cambridgeinternational.org/alevel", "2 Syllabus overview", "Aims", "The aims describe the purposes of a course based on this syllabus."],
      ["-- 42 of 49 --", "43 www.cambridgeinternational.org/alevel", "What else you need to know", "Before you start", "Previous study", "We recommend prior Computer Science study."],
      ["-- 46 of 49 --", "47 www.cambridgeinternational.org/alevel", "How students, teachers and higher education can use the grades", "Assessment at Cambridge International A Level", "Assessment confirms achievement and performance."],
    ];
    const expected = ["assessment_requirement", "competency", "competency", "prerequisite", "assessment_requirement"];

    pages.forEach((lines, index) => {
      const result = ingestExtractedCurriculum(
        { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
        lines.join("\n"),
        { pageCount: 49 },
      );
      expect(result.knowledge[0]?.kind).toBe(expected[index]);
    });
  });

  it("classifies Cambridge administrative and version-history pages by their actual purpose", () => {
    const pages = [
      ["-- 43 of 49 --", "44 www.cambridgeinternational.org/alevel", "What else you need to know", "Making entries", "Exam administration", "Exams officers submit entries."],
      ["-- 44 of 49 --", "45 www.cambridgeinternational.org/alevel", "Access arrangements", "Modified papers", "Reasonable adjustments for candidates."],
      ["-- 45 of 49 --", "46 www.cambridgeinternational.org/alevel", "After the exam", "Grading and reporting", "Grades A*, A, B, C, D or E."],
      ["-- 47 of 49 --", "48 www.cambridgeinternational.org/alevel", "Changes to this syllabus for 2027, 2028 and 2029", "Changes to version 3", "A weblink on page 43 has been updated."],
    ];
    const expected = ["guidance", "constraint", "assessment_requirement", "note"];

    pages.forEach((lines, index) => {
      const result = ingestExtractedCurriculum(
        { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
        lines.join("\n"),
        { pageCount: 49 },
      );
      expect(result.knowledge[0]?.kind).toBe(expected[index]);
    });
  });

  it("classifies end-matter feedback and accessibility notices as notes, not topics", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      [
        "-- 48 of 49 --",
        "School feedback: A lasting passion for learning.",
        "Feedback from: Deputy Principal.",
        "We are committed to making our documents accessible in accordance with the WCAG 2.1 Standard.",
        "© Cambridge University Press & Assessment September 2024",
      ].join("\n"),
      { pageCount: 49 },
    );

    expect(result.knowledge).toHaveLength(1);
    expect(result.knowledge[0].kind).toBe("note");
    expect(result.knowledge[0].knowledgeKey).toBe("note:page-48");
  });

  it("keeps syllabus overview indexes separate while retaining real A Level content sections", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      [
        "-- 8 of 49 --",
        "9 www.cambridgeinternational.org/alevel",
        "Syllabus overview",
        "Content overview",
        "AS Level content",
        "1 Information representation",
        "1.1 Data Representation",
        "1.2 Multimedia – Graphics, Sound",
        "-- 9 of 49 --",
        "10 www.cambridgeinternational.org/alevel",
        "Syllabus overview",
        "A Level content",
        "13 Data Representation",
        "13.1 User-defined data types",
        "13.2 File organisation and access",
        "-- 31 of 49 --",
        "Cambridge International AS & A Level Computer Science syllabus. Subject content",
        "32 www.cambridgeinternational.org/alevel",
        "A Level content",
        "13 Data Representation",
        "13.1 User-defined data types",
        "Candidates should be able to:",
        "Define and use non-composite types.",
        "13.2 File organisation and access",
        "Candidates should be able to:",
        "Show understanding of methods of file access.",
      ].join("\n"),
      { pageCount: 49 },
    );

    expect(result.knowledge.map((item) => item.knowledgeKey)).toEqual([
      "topic:page-8",
      "topic:page-9",
      "topic:page-31-context",
      "content_scope:section-13.1-page-31",
      "content_scope:section-13.2-page-31",
    ]);
    expect(result.knowledge[0]?.kind).toBe("topic");
    expect(result.knowledge[1]?.kind).toBe("topic");
    expect(result.knowledge[2]?.kind).toBe("topic");
    expect(result.knowledge[3]?.content).toContain("Define and use non-composite types");
    expect(result.knowledge[4]?.content).toContain("methods of file access");
  });

  it("does not mistake a contents-page section reference for syllabus content", () => {
    const result = ingestExtractedCurriculum(
      { authority: "Cambridge International", sourceUrl: "https://example.org/syllabus.pdf" },
      [
        "-- 9 of 49 --",
        "10 www.cambridgeinternational.org/alevel",
        "20.2 File Processing and Exception Handling",
        "School feedback: candidates are well prepared for university.",
        "Feedback from: US Higher Education Advisory Council",
        "-- 37 of 49 --",
        "38 www.cambridgeinternational.org/alevel",
        "20.2 File Processing and Exception Handling",
        "Candidates should be able to:",
        "Write code to perform file-processing operations.",
        "Open and close files.",
      ].join("\n"),
      { pageCount: 49 },
    );

    const chunks = result.knowledge.filter((item) => item.provenance.sourceSection === "20.2");
    expect(chunks).toHaveLength(1);
    expect(chunks[0].provenance.pdfPage).toBe(37);
    expect(chunks[0].provenance.sourcePage).toBe(38);
    expect(chunks[0].content).toContain("Write code to perform file-processing operations.");
    expect(chunks[0].content).not.toContain("School feedback");
  });
});
