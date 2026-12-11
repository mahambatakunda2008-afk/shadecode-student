import { describe, expect, it } from "vitest";
import {
  installPdfJsCanvasPolyfills,
  hasVisualReferenceInText,
  pagesRequiringVisualInspection,
  validateQuestionTraceability,
  reconstructPdfPageText,
  applyQuestionCorrections,
  buildPaperSourceText,
  extractTopLevelQuestionsFromPages,
  normalizePageRange,
  selectPaperQuestions,
  type PaperQuestion,
} from "./paperLearning";

describe("paper question-to-lesson traceability", () => {
  const questions = [
    { questionNumber: "1", sourcePageStart: 3, sourcePageEnd: 4 },
    { questionNumber: "2", sourcePageStart: 5, sourcePageEnd: 6 },
  ];

  it("requires every in-scope question to be referenced by a block on its source pages", () => {
    expect(validateQuestionTraceability(questions, [
      { questionNumbers: ["1"], sourcePages: [3, 4] },
      { questionNumbers: ["2"], sourcePages: [6] },
    ])).toBe(true);
  });

  it("rejects missing questions, unknown references and mismatched source pages", () => {
    expect(validateQuestionTraceability(questions, [{ questionNumbers: ["1"], sourcePages: [3] }])).toBe(false);
    expect(validateQuestionTraceability(questions, [
      { questionNumbers: ["1"], sourcePages: [5] },
      { questionNumbers: ["2"], sourcePages: [6] },
    ])).toBe(false);
    expect(validateQuestionTraceability(questions, [
      { questionNumbers: ["1", "9"], sourcePages: [3, 6] },
      { questionNumbers: ["2"], sourcePages: [6] },
    ])).toBe(false);
  });
});

describe("paper visual inspection page selection", () => {
  it("also inspects pages whose extracted mathematics carries quality warnings", () => {
    const pages = [
      { pageNumber: 2, text: "Define momentum.", textHash: "a", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
      { pageNumber: 3, text: "The speed is 3.0 × 10^8 m s-1.", textHash: "b", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
      { pageNumber: 4, text: "A replacement glyph appears: \uFFFD.", textHash: "c", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
    ];
    expect(pagesRequiringVisualInspection(pages)).toEqual([3, 4]);
  });

  it("selects every figure-bearing page in the supplied 9702/22/O/N/24 paper", () => {
    const references = [
      [3, "A sphere falls through a liquid, as shown in Fig. 1.1."],
      [5, "The child travels down a slope, as shown in Fig. 2.1."],
      [6, "Point C is shown in Fig. 2.2. Sketch the graph on Fig. 2.3."],
      [7, "The variation of stress with strain is shown in Fig. 3.1."],
      [8, "A wire holds a shelf horizontally as shown in Fig. 3.2."],
      [9, "Use Fig. 3.1 to state and explain the behaviour."],
      [10, "A stationary wave is formed in the pipe, as illustrated in Fig. 4.1."],
      [12, "The circuit is shown in Fig. 5.1."],
      [14, "The proton and nucleon numbers are shown in Fig. 6.1."],
      [15, "The velocities are shown in Fig. 6.2."],
    ] as const;
    const pages = references.map(([pageNumber, text]) => ({
      pageNumber,
      text,
      textHash: String(pageNumber),
      visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false },
    }));
    expect(pagesRequiringVisualInspection(pages)).toEqual(references.map(([pageNumber]) => pageNumber));
  });

  it("requires visual inspection for pages with no selectable text, including scanned pages", () => {
    const pages = [
      { pageNumber: 1, text: "Define momentum.", textHash: "a", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
      { pageNumber: 2, text: "   ", textHash: "b", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
      { pageNumber: 3, text: "", textHash: "c", visual: { width: 612, height: 792, imageCount: 1, vectorGraphicCount: 0, hasVisualContent: true } },
    ];
    expect(pagesRequiringVisualInspection(pages)).toEqual([2, 3]);
  });

  it("does not treat ordinary instruction wording as a visual reference", () => {
    const pages = [
      { pageNumber: 1, text: "The number of marks for each question is shown in brackets [ ].", textHash: "a", visual: { width: 595, height: 842, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
      { pageNumber: 2, text: "The sphere moves as shown in Fig. 1.1.", textHash: "b", visual: { width: 595, height: 842, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
    ];
    expect(pagesRequiringVisualInspection(pages)).toEqual([2]);
  });

  it("includes pages with detected graphics and pages whose wording references visuals", () => {
    const pages = [
      { pageNumber: 3, text: "Define momentum.", textHash: "a", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
      { pageNumber: 4, text: "Use Fig. 2.1 to determine the gradient.", textHash: "b", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } },
      { pageNumber: 5, text: "Calculate the resistance.", textHash: "c", visual: { width: 612, height: 792, imageCount: 1, vectorGraphicCount: 0, hasVisualContent: true } },
      // PDF.js reports vector paths for text glyphs too. A path count alone
      // must not turn an otherwise text-only page into a diagram requirement.
      { pageNumber: 6, text: "State the principle of conservation of momentum.", textHash: "d", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 209, hasVisualContent: false } },
    ];
    expect(pagesRequiringVisualInspection(pages)).toEqual([4, 5]);
  });
});

describe("paper learning PDF runtime", () => {
  it("installs the geometry APIs PDF.js needs before loading documents", async () => {
    await installPdfJsCanvasPolyfills();
    const globals = globalThis as unknown as Record<string, unknown>;
    expect(globals.DOMMatrix).toBeTruthy();
    expect(globals.ImageData).toBeTruthy();
    expect(globals.Path2D).toBeTruthy();
  });
});

describe("PDF page text reconstruction", () => {
  it("keeps nearby PDF rows in strict top-to-bottom order when content items are shuffled", () => {
    const text = reconstructPdfPageText([
      { str: "lower-right", transform: [1, 0, 0, 1, 90, 678], width: 45 },
      { str: "upper-right", transform: [1, 0, 0, 1, 90, 700], width: 45 },
      { str: "lower-left", transform: [1, 0, 0, 1, 40, 680], width: 40 },
      { str: "upper-left", transform: [1, 0, 0, 1, 40, 702], width: 40 },
      { str: "middle", transform: [1, 0, 0, 1, 40, 690], width: 35 },
    ]);
    expect(text).toBe("upper-left upper-right\nmiddle\nlower-left lower-right");
  });

  it("orders PDF text by visual coordinates instead of content-stream order", () => {
    const text = reconstructPdfPageText([
      { str: "second", transform: [1, 0, 0, 1, 80, 700], width: 30 },
      { str: "Question", transform: [1, 0, 0, 1, 40, 700], width: 35 },
      { str: "next line", transform: [1, 0, 0, 1, 40, 680], width: 50 },
    ]);
    expect(text).toBe("Question second\nnext line");
  });
});

describe("paper learning page scope", () => {
  it("keeps a valid inclusive page range inside the document", () => {
    expect(normalizePageRange(1, 8, 20)).toEqual({ start: 1, end: 8 });
    expect(normalizePageRange(4, 99, 10)).toEqual({ start: 4, end: 10 });
  });

  it("repairs invalid or reversed ranges without producing an empty scope", () => {
    expect(normalizePageRange(0, 0, 10)).toEqual({ start: 1, end: 1 });
    expect(normalizePageRange(8, 3, 10)).toEqual({ start: 8, end: 8 });
    expect(normalizePageRange(99, 120, 10)).toEqual({ start: 10, end: 10 });
  });
});

describe("paper learning question provenance", () => {
  it("extracts top-level questions while preserving page spans and rejecting subparts", () => {
    const questions = extractTopLevelQuestionsFromPages([
      {
        pageNumber: 1,
        text: "1. Solve the equation.\n(a) Show that x is positive.\n[4]\n2) Explain the graph.\n2 (a) State the gradient.\n[3]",
      },
      {
        pageNumber: 2,
        text: "Continue question 2 with your reasoning.\n3. A particle moves at constant speed.\n[5]",
      },
    ]);
    expect(questions.map(question => question.questionNumber)).toEqual(["1", "2", "3"]);
    expect(questions[0]).toMatchObject({ sourcePageStart: 1, sourcePageEnd: 1, marks: 4 });
    expect(questions[1]).toMatchObject({ sourcePageStart: 1, sourcePageEnd: 2, marks: 3 });
    expect(questions[2]).toMatchObject({ sourcePageStart: 2, sourcePageEnd: 2, marks: 5 });
    expect(questions[0].questionText).toContain("(a)");
  });

  it("recovers all six questions from split Cambridge starts and excludes page furniture from provenance", () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: "3\n9702/22/O/N/24\n© UCLES 2024\n[Turn over]\n1\n(a) State what is meant by a vector quantity.\n(b) A sphere falls through a liquid.\n(i) Determine the SI base units. [3]" },
      { pageNumber: 4, text: "4\n9702/22/O/N/24\n(iii) Calculate the weight. [2]\n[Total: 7]\n© UCLES 2024" },
      { pageNumber: 5, text: "5\n9702/22/O/N/24\n© UCLES 2024\n[Turn over]\n2\n(a) Define momentum.\n(b) Determine the average resultant force. [2]" },
      { pageNumber: 6, text: "6\n9702/22/O/N/24\n(c) Calculate the distance travelled. [2]\n(d) Determine the braking force. [2]\n[Total: 10]\n© UCLES 2024" },
      { pageNumber: 7, text: "7\n9702/22/O/N/24\n[Turn over]\n3\n(a) Determine the Young modulus from Fig. 3.1. [2]" },
      { pageNumber: 8, text: "8\n9702/22/O/N/24\n(b) State the conditions for equilibrium. [2]" },
      { pageNumber: 9, text: "9\n9702/22/O/N/24\n(c) Determine the tension in the wire. [3]\n[Total: 12]\n© UCLES 2024" },
      { pageNumber: 10, text: "10\n9702/22/O/N/24\n[Turn over]\n4\n(a) Explain the physical principle shown. [2]" },
      { pageNumber: 11, text: "11\n9702/22/O/N/24\n(b) Calculate the required value. [3]\n[Total: 8]\n© UCLES 2024" },
      { pageNumber: 12, text: "12\n9702/22/O/N/24\n[Turn over]\n5\n(a) State the relevant law. [2]" },
      { pageNumber: 13, text: "13\n9702/22/O/N/24\n(b) Explain the observed result. [3]\n[Total: 12]\n© UCLES 2024" },
      { pageNumber: 14, text: "14\n9702/22/O/N/24\n[Turn over]\n6\n(a) Define the quantity. [2]" },
      { pageNumber: 15, text: "15\n9702/22/O/N/24\n(b) Determine the final answer. [3]\n[Total: 11]\n© UCLES 2024" },
    ]);
    expect(questions.map(question => question.questionNumber)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(questions.map(question => [question.sourcePageStart, question.sourcePageEnd])).toEqual([
      [3, 4], [5, 6], [7, 9], [10, 11], [12, 13], [14, 15],
    ]);
    expect(questions.map(question => question.marks)).toEqual([7, 10, 12, 8, 12, 11]);
    expect(questions[0].questionText).toContain("(iii) Calculate the weight.");
  });

  it("returns no fabricated questions for pages without numbering", () => {
    expect(extractTopLevelQuestionsFromPages([
      { pageNumber: 4, text: "This page contains a diagram and explanatory prose only." },
    ])).toEqual([]);
  });

  it("preserves an explicit empty-text warning instead of inventing a page", () => {
    expect(buildPaperSourceText([{ pageNumber: 3, text: "", textHash: "x", visual: { width: 612, height: 792, imageCount: 0, vectorGraphicCount: 0, hasVisualContent: false } }]))
      .toContain("[No selectable text extracted. The page may contain an image, scan, or diagram.]");
  });

  it("surfaces detected visual content without pretending to understand the pixels", () => {
    const source = buildPaperSourceText([{
      pageNumber: 5,
      text: "A particle moves.",
      textHash: "x",
      visual: {
        width: 612,
        height: 792,
        imageCount: 1,
        vectorGraphicCount: 4,
        hasVisualContent: true,
      },
    }]);
    expect(source).toContain("VISUAL CONTENT DETECTED");
    expect(source).toContain("1 embedded image operation(s)");
    expect(source).toContain("Do not invent what it contains");
  });
});


describe("Cambridge question boundary regression", () => {
  it("recognises Cambridge '1 (a)' boundaries and preserves every subpart", () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: "1   (a) State what is meant by a vector quantity.\n(b) A sphere falls through a liquid.\n(i) Determine the SI base units. [3]\n(ii) State an equation. [1]" },
      { pageNumber: 4, text: "(iii) Calculate the weight. [2]\n[Total: 7]" },
      { pageNumber: 5, text: "2   (a) Describe the motion shown.\n(b) Use the graph to determine the acceleration." },
      { pageNumber: 6, text: "3   (a) Define stress.\n(b) Explain the graph." },
    ]);
    expect(questions.map(question => question.questionNumber)).toEqual(["1", "2", "3"]);
    expect(questions[0].sourcePageStart).toBe(3);
    expect(questions[0].sourcePageEnd).toBe(4);
    expect(questions[0].marks).toBe(7);
    expect(questions[0].questionText).toContain("(a) State what is meant");
    expect(questions[0].questionText).toContain("(iii) Calculate the weight");
    expect(questions[0].questionText).toContain("(ii) State an equation");
  });
});

describe("paper learning question selection", () => {
  const questions = [
    { questionNumber: "1", questionText: "Algebra" },
    { questionNumber: "2", questionText: "Functions" },
    { questionNumber: "3", questionText: "Trigonometry" },
  ];

  it("selects only requested top-level questions and preserves order", () => {
    expect(selectPaperQuestions(questions, ["3", "1"])).toEqual({
      selected: [questions[0], questions[2]],
      requestedNumbers: ["3", "1"],
      missingNumbers: [],
    });
  });

  it("reports requested questions that cannot be traced", () => {
    expect(selectPaperQuestions(questions, ["2", "9"])).toEqual({
      selected: [questions[1]],
      requestedNumbers: ["2", "9"],
      missingNumbers: ["9"],
    });
  });

  it("treats an empty selection as full-page scope", () => {
    expect(selectPaperQuestions(questions, [])).toEqual({
      selected: questions,
      requestedNumbers: [],
      missingNumbers: [],
    });
  });
});

describe("paper learning source correction", () => {
  it("accepts a valid correction while leaving the original object unchanged", () => {
    const original: PaperQuestion[] = [{
      questionNumber: "3",
      sourcePageStart: 2,
      sourcePageEnd: 2,
      questionText: "Calculate the resistance.",
      extractionMethod: "deterministic-top-level-numbering",
      extractionConfidence: 0.91,
      marks: 2,
    }];
    const result = applyQuestionCorrections(original, [{ questionNumber: "3", correctedText: "Calculate the resistance of the wire." }]);
    expect(result.appliedNumbers).toEqual(["3"]);
    expect(result.invalidNumbers).toEqual([]);
    expect(result.questions[0].questionText).toBe("Calculate the resistance of the wire.");
    expect(original[0].questionText).toBe("Calculate the resistance.");
  });

  it("rejects corrections for questions outside the extracted index", () => {
    const original = [{ questionNumber: "1", questionText: "Known question" }];
    const result = applyQuestionCorrections(original, [{ questionNumber: "9", correctedText: "Unknown question" }]);
    expect(result.invalidNumbers).toEqual(["9"]);
    expect(result.appliedNumbers).toEqual([]);
    expect(result.questions).toEqual(original);
  });

  it("ignores empty and overlong corrections rather than replacing source text", () => {
    const original = [{ questionNumber: "1", questionText: "Known question" }];
    const result = applyQuestionCorrections(original, [
      { questionNumber: "1", correctedText: " " },
      { questionNumber: "1", correctedText: "x".repeat(6001) },
    ]);
    expect(result.appliedNumbers).toEqual([]);
    expect(result.questions).toEqual(original);
  });
});
describe("paper visual reference detection", () => {
  it("flags figure, graph, circuit and table references for page-image inspection", () => {
    for (const text of [
      "Determine the gradient from Fig. 3.1.",
      "Use the graph to calculate the acceleration.",
      "The circuit shown below contains two resistors.",
      "Complete Table 2.1 using your measurements.",
      "Compare the particles using the nuclear chart.",
    ]) {
      expect(hasVisualReferenceInText(text)).toBe(true);
    }
  });

  it("does not flag ordinary prose as a visual reference", () => {
    expect(hasVisualReferenceInText("Define momentum and state its SI unit.")).toBe(false);
  });
});


describe("paper learning default page range", () => {
  it("uses every page when both optional page fields are blank or missing", async () => {
    const { resolvePaperPageRange } = await import("./paperLearning");
    expect(resolvePaperPageRange("", "", 16)).toEqual({ start: 1, end: 16 });
    expect(resolvePaperPageRange(null, null, 16)).toEqual({ start: 1, end: 16 });
  });

  it("supports an explicit range while defaulting a missing endpoint", async () => {
    const { resolvePaperPageRange } = await import("./paperLearning");
    expect(resolvePaperPageRange("3", "", 16)).toEqual({ start: 3, end: 16 });
    expect(resolvePaperPageRange("", "8", 16)).toEqual({ start: 1, end: 8 });
    expect(resolvePaperPageRange("3", "8", 16)).toEqual({ start: 3, end: 8 });
  });
});


describe("9702/22/O/N/24 source-paper extraction regression", () => {
  it("preserves all six real Cambridge question boundaries, page spans and declared totals", () => {
    const questions = extractTopLevelQuestionsFromPages([
      { pageNumber: 3, text: "1   (a) State what is meant by a vector quantity.\n(b) A sphere falls vertically through a liquid.\n(i) Determine the SI base units of η. [3]\n(ii) State an equation showing the relationship between W, D and U. [1]" },
      { pageNumber: 4, text: "(iii) The volume of the sphere is 4.6 cm3. The drag force D is 0.32 N.\nCalculate the weight of the sphere. [2]\n[Total: 7]" },
      { pageNumber: 5, text: "2   (a) Define momentum.\n(b) A child stands on a scooter. Determine the average resultant force. [2]\n(c) Later, the child travels down a slope. Calculate the distance x travelled. [2]" },
      { pageNumber: 6, text: "(d) At point B, the child applies the brake.\n(i) Determine the magnitude of the braking force. [2]\n(ii) Sketch the variation of kinetic energy with distance. [3]\n[Total: 10]" },
      { pageNumber: 7, text: "3   (a) The variation of stress with strain for metal P is shown in Fig. 3.1. [2]\n(i) Use Fig. 3.1 to determine the Young modulus. [2]\n(ii) Show the limit of proportionality. [1]" },
      { pageNumber: 8, text: "(b) Describe the behaviour of the metal. [3]" },
      { pageNumber: 9, text: "(c) Determine the required value from the graph. [3]\n[Total: 12]" },
      { pageNumber: 10, text: "4   (a) Describe the formation of a stationary wave. [2]\n(b) Explain the position of nodes and antinodes. [3]" },
      { pageNumber: 11, text: "(ii) Determine the frequency of the sound wave. [3]\n(iii) State and explain the change made to the frequency. [2]\n[Total: 8]" },
      { pageNumber: 12, text: "5   (a) Define electric potential difference. [1]\n(b) A power supply, three resistors and component X are connected in a circuit. [1]\n(ii) Show that the p.d. across the 0.86 Ω resistor is 6.0 V. [1]" },
      { pageNumber: 13, text: "(iii) Determine the current I1. [2]\n(iv) Calculate the p.d. across component X. [2]\n(v) Calculate the power dissipated in X. [2]\n(vi) Determine the percentage efficiency. [2]\n(vii) State what happens to the current. [1]\n[Total: 12]" },
      { pageNumber: 14, text: "6   (a) Compare an α-particle with a β+ particle in terms of their masses and charges. [3]\n(b) Nucleus P undergoes α-decay. [1]\n(i) Show the proton number and nucleon number of Q. [1]" },
      { pageNumber: 15, text: "(ii) State the names of the particles emitted. [2]\n(c) Use conservation of momentum to determine θ. [3]\n(ii) Calculate the kinetic energy of the α-particle. [2]\n[Total: 11]" },
      { pageNumber: 16, text: "BLANK PAGE" },
    ]);
    expect(questions.map(question => question.questionNumber)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(questions.map(question => [question.sourcePageStart, question.sourcePageEnd])).toEqual([
      [3, 4], [5, 6], [7, 9], [10, 11], [12, 13], [14, 15],
    ]);
    expect(questions.map(question => question.marks)).toEqual([7, 10, 12, 8, 12, 11]);
    expect(questions.reduce((total, question) => total + (question.marks ?? 0), 0)).toBe(60);
  });
});
