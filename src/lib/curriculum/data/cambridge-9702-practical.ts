export type Cambridge9702PracticalPaper = 3 | 5;
export type Cambridge9702PracticalLevel = "as_level" | "a_level";
export type Cambridge9702PracticalSkill =
  | "measurement"
  | "data-presentation"
  | "analysis"
  | "planning"
  | "uncertainty"
  | "evaluation"
  | "safety";

export interface Cambridge9702PracticalRequirement {
  id: string;
  paper: Cambridge9702PracticalPaper | "course";
  level: Cambridge9702PracticalLevel | "both";
  skill: Cambridge9702PracticalSkill;
  requirement: string;
  status: "draft";
  syllabusPage: number;
}

/**
 * Practical assessment requirements from Cambridge International AS & A Level Physics 9702,
 * syllabus 2025-2027, version 2 (October 2026). Requirements are paraphrased and remain draft
 * pending teacher review. A virtual simulation can train analysis and planning, but cannot certify
 * hands-on apparatus competence.
 */
export const CAMBRIDGE_9702_PRACTICAL_REQUIREMENTS: Cambridge9702PracticalRequirement[] = [
  { id: "9702-practical-course-time", paper: "course", level: "both", skill: "measurement", requirement: "Build practical work into the whole course; Cambridge recommends that at least 20% of learning time is spent doing practical work individually or in small groups, excluding time spent only watching demonstrations.", status: "draft", syllabusPage: 42 },
  { id: "9702-p3-setup", paper: 3, level: "as_level", skill: "measurement", requirement: "Set up apparatus independently, follow written instructions and diagrams including circuit diagrams, collect sufficient readings, repeat readings where appropriate, and use analogue and digital instruments.", status: "draft", syllabusPage: 44 },
  { id: "9702-p3-instruments", paper: 3, level: "as_level", skill: "measurement", requirement: "Measure with common apparatus including millimetre scales, protractors, balances, newton meters, electrical meters, measuring cylinders, calipers, micrometers, thermometers and stopwatches; time multiple oscillations when determining a period.", status: "draft", syllabusPage: 44 },
  { id: "9702-p3-quality", paper: 3, level: "as_level", skill: "measurement", requirement: "Record accurate, reasonable measurements and choose a range of values as large as the apparatus and instructions safely allow.", status: "draft", syllabusPage: 44 },
  { id: "9702-p3-tables", paper: 3, level: "as_level", skill: "data-presentation", requirement: "Prepare one results table with raw and calculated values, complete every column, and use headings that identify both the physical quantity and its unit.", status: "draft", syllabusPage: 45 },
  { id: "9702-p3-precision", paper: 3, level: "as_level", skill: "data-presentation", requirement: "Record raw readings to consistent precision compatible with the instrument, show calculation working and use a justified number of significant figures.", status: "draft", syllabusPage: 45 },
  { id: "9702-p3-graph-layout", paper: 3, level: "as_level", skill: "data-presentation", requirement: "Label graph axes with quantities and units, choose readable scales that use at least half the grid in each direction, and use a false origin where appropriate.", status: "draft", syllabusPage: 45 },
  { id: "9702-p3-graph-plot", paper: 3, level: "as_level", skill: "data-presentation", requirement: "Plot all data points accurately, draw an appropriate best-fit straight line or curve, draw tangents where needed, and identify any anomalous point that is excluded from the trend line.", status: "draft", syllabusPage: 46 },
  { id: "9702-p3-graph-analysis", paper: 3, level: "as_level", skill: "analysis", requirement: "Interpret a graph using y = mx + c, read coordinates, determine gradients and y-intercepts, and use points separated by a substantial fraction of the line when calculating a gradient.", status: "draft", syllabusPage: 46 },
  { id: "9702-p3-uncertainty", paper: 3, level: "as_level", skill: "uncertainty", requirement: "Estimate absolute and percentage uncertainties, convert between them, and use half the range of repeated readings as an absolute uncertainty where appropriate.", status: "draft", syllabusPage: 46 },
  { id: "9702-p3-conclusions", paper: 3, level: "as_level", skill: "analysis", requirement: "Draw conclusions, determine experimental constants, assess whether data support a hypothesis, make predictions and compare percentage differences with stated uncertainties.", status: "draft", syllabusPage: 47 },
  { id: "9702-p3-evaluation", paper: 3, level: "as_level", skill: "evaluation", requirement: "Identify limitations and significant uncertainty sources, then propose realistic apparatus or procedure changes that improve accuracy or extend the investigation; explain changes clearly in words or diagrams.", status: "draft", syllabusPage: 47 },
  { id: "9702-p5-variables", paper: 5, level: "a_level", skill: "planning", requirement: "For an investigation, identify the independent variable, dependent variable and variables that must be kept constant.", status: "draft", syllabusPage: 50 },
  { id: "9702-p5-method", paper: 5, level: "a_level", skill: "planning", requirement: "Describe how to vary and measure the independent variable, measure the dependent variable, control other variables, and provide a clear labelled apparatus diagram and workable procedure.", status: "draft", syllabusPage: 50 },
  { id: "9702-p5-analysis-plan", paper: 5, level: "a_level", skill: "planning", requirement: "Explain how collected data will be processed, including derived quantities and graph gradients or intercepts needed to obtain the required result.", status: "draft", syllabusPage: 51 },
  { id: "9702-p5-safety", paper: 5, level: "a_level", skill: "safety", requirement: "Assess experimental risks and describe specific precautions that reduce those risks; include relevant apparatus, calibration or control details.", status: "draft", syllabusPage: 51 },
  { id: "9702-p5-instrumentation", paper: 5, level: "a_level", skill: "measurement", requirement: "Explain how an oscilloscope, light gates and data-logger sensors can be used to measure voltage, current, time, frequency, velocity and acceleration.", status: "draft", syllabusPage: 51 },
  { id: "9702-p5-models", paper: 5, level: "a_level", skill: "analysis", requirement: "Rearrange relationships into y = mx + c, y = ax^n and y = ae^(kx), and select linear or logarithmic plots to determine unknown constants.", status: "draft", syllabusPage: 51 },
  { id: "9702-p5-results", paper: 5, level: "a_level", skill: "data-presentation", requirement: "Prepare results tables with suitable units and significant figures, calculate derived values, plot error bars, and draw both a best-fit line and a worst acceptable line.", status: "draft", syllabusPage: 52 },
  { id: "9702-p5-conclusion", paper: 5, level: "a_level", skill: "analysis", requirement: "Use graph gradients and intercepts to derive constants and state conclusions with appropriate units and significant figures.", status: "draft", syllabusPage: 52 },
  { id: "9702-p5-uncertainty", paper: 5, level: "a_level", skill: "uncertainty", requirement: "Convert absolute, fractional and percentage uncertainties, estimate uncertainty in derived quantities and graph gradients or intercepts, and report each result with its uncertainty and unit.", status: "draft", syllabusPage: 52 },
  { id: "9702-p5-lab-experience", paper: 5, level: "a_level", skill: "planning", requirement: "Develop planning skill through repeated cycles of designing an experiment, carrying it out in a laboratory and evaluating the method; a written Paper 5 alone does not replace laboratory experience.", status: "draft", syllabusPage: 49 },
];

export const CAMBRIDGE_9702_PRACTICAL_ASSESSMENT = [
  {
    paper: 3 as const,
    title: "Advanced Practical Skills",
    mode: "laboratory practical" as const,
    durationMinutes: 120,
    marks: 40,
    questionCount: 2,
    marksPerQuestion: 20,
    questionStructure: "Question 1 collects data, plots a graph and draws conclusions; Question 2 collects data and draws conclusions, with an inaccurate method to evaluate and improve.",
    contextMayBeOutsideTheory: true,
    assessmentObjective: "AO3",
    asLevelWeightingPercent: 23,
    aLevelWeightingPercent: 11.5,
    level: "as_level" as const,
  },
  {
    paper: 5 as const,
    title: "Planning, Analysis and Evaluation",
    mode: "written paper" as const,
    durationMinutes: 75,
    marks: 30,
    questionCount: 2,
    marksPerQuestion: 15,
    questionStructure: "Question 1 plans an investigation; Question 2 analyses supplied experimental data, draws conclusions and evaluates uncertainty.",
    contextMayBeOutsideTheory: true,
    assessmentObjective: "AO3",
    asLevelWeightingPercent: 0,
    aLevelWeightingPercent: 11.5,
    level: "a_level" as const,
  },
] as const;
