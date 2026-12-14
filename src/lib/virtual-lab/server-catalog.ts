import type { VirtualLabActivity } from "./contracts";
import { canDiscoverVirtualLabActivity } from "./contracts";

/**
 * Server-owned allowlist of reviewed, published activities.
 * These are original Shadecode learning activities mapped to the named
 * Cambridge syllabus outcomes. Models are not evidence of physical competence.
 */
const PUBLISHED_VIRTUAL_LAB_ACTIVITIES: Readonly<Record<string, readonly VirtualLabActivity[]>> = Object.freeze({
  "biology.osmosis.potato-cylinders": [{
    schemaVersion: 1,
    id: "biology.osmosis.potato-cylinders",
    version: 1,
    title: "Osmosis in potato cylinders",
    description: "Analyse learner-recorded potato-cylinder masses across sucrose concentrations and estimate the isotonic concentration.",
    status: "published",
    provenance: {
      contentType: "original",
      sourceNotes: [
        "Original Shadecode activity and data-analysis workflow.",
        "Mapped to Cambridge International AS & A Level Biology 9700 (2025–2027), topic 4.2, learning outcome 4.2.2: investigate osmosis using plant tissue and non-living materials.",
        "This workspace analyses learner-entered measurements; it does not generate or verify physical experimental results.",
      ],
      originalityNotice: "Not endorsed by or affiliated with Cambridge International Education.",
    },
    curriculum: {
      board: "cambridge", qualificationCode: "9700", level: "AS", subjectCode: "9700",
      syllabusEdition: "2025-2027", topicIds: ["4.2"], objectiveIds: ["4.2.2"],
      source: {
        title: "Cambridge International AS & A Level Biology 9700 syllabus for 2025, 2026 and 2027",
        url: "https://www.cambridgeinternational.org/Images/664560-2025-2027-syllabus.pdf",
        publisher: "Cambridge University Press & Assessment", retrievedAt: "2026-12-14",
        sections: ["Topic 4.2 Movement into and out of cells", "Learning outcome 4.2.2", "Practical assessment"],
      },
    },
    investigation: {
      objective: "Investigate how sucrose concentration affects percentage mass change in potato tissue and estimate the isotonic concentration.",
      apparatus: [
        { id: "potato", name: "Potato cylinders" },
        { id: "balance", name: "Balance", notes: "Record resolution and uncertainty with the real apparatus." },
        { id: "solutions", name: "Sucrose solutions of known concentrations" },
        { id: "containers", name: "Labelled containers" },
        { id: "timer", name: "Stop-clock" },
        { id: "blotting", name: "Paper towel for consistent blotting" },
      ],
      safetyControls: [
        { hazard: "Cutting potato cylinders", control: "Use a suitable cutting tool only under teacher supervision and cut away from fingers.", severity: "moderate", required: true },
        { hazard: "Spilled solutions and wet benches", control: "Clean spills promptly and keep the work area dry.", severity: "low", required: true },
      ],
      variables: [
        { id: "sucrose-concentration", name: "Sucrose concentration", role: "independent", unit: "mol dm⁻³" },
        { id: "percentage-mass-change", name: "Percentage change in mass", role: "dependent", unit: "%" },
        { id: "cylinder-size", name: "Potato cylinder dimensions", role: "controlled", controlMethod: "Use cylinders of equal dimensions." },
        { id: "immersion-time", name: "Immersion time", role: "controlled", unit: "min", controlMethod: "Keep immersion time constant." },
        { id: "temperature", name: "Temperature", role: "controlled", unit: "°C", controlMethod: "Keep solutions at the same temperature." },
      ],
      procedure: [
        "Prepare equal-sized potato cylinders and record each initial mass.",
        "Place cylinders in labelled sucrose solutions of known concentration for the same duration.",
        "Remove each cylinder, blot consistently and record its final mass.",
        "Calculate percentage mass change for each sample.",
        "Plot percentage mass change against sucrose concentration and estimate the zero-change concentration.",
      ],
      prerequisites: ["Osmosis and water potential", "Percentage change", "Interpreting scatter graphs"],
    },
    requiredCapabilities: ["learner_measurement_entry", "data_table", "scatter_plot", "linear_interpolation"],
    expectedArtefactTypes: ["measurement_table", "percentage_mass_change", "concentration_graph", "isotonic_estimate"],
    offline: { supported: true, assetIds: [] },
    assessment: {
      supportedModes: ["guided", "independent"],
      evidenceTypes: ["learner_recorded_measurement", "automated_check"],
      selfAssessmentAllowed: true, teacherReviewRequired: false,
    },
  }],
  "chemistry.titration.hcl-naoh": [{
    schemaVersion: 1,
    id: "chemistry.titration.hcl-naoh",
    version: 1,
    title: "Strong acid–strong alkali titration",
    description: "Explore a quantitative 1:1 acid–alkali titration model, record simulated endpoint titres and calculate an unknown concentration.",
    status: "published",
    provenance: {
      contentType: "original",
      sourceNotes: [
        "Original Shadecode quantitative learning simulation.",
        "Mapped to Cambridge International AS & A Level Chemistry 9701 (2025–2027), Paper 3 practical assessment: burette technique, rough titration, concordant titres and acid–alkali titrations with indicators.",
        "The model uses idealised strong monoprotic acid and strong monobasic alkali behaviour; it does not represent a physical laboratory measurement.",
      ],
      originalityNotice: "Not endorsed by or affiliated with Cambridge International Education.",
    },
    curriculum: {
      board: "cambridge", qualificationCode: "9701", level: "AS", subjectCode: "9701",
      syllabusEdition: "2025-2027", topicIds: ["practical-assessment"], objectiveIds: ["paper-3-titration", "acid-alkali-titration"],
      source: {
        title: "Cambridge International AS & A Level Chemistry 9701 syllabus for 2025, 2026 and 2027",
        url: "https://www.cambridgeinternational.org/Images/664563-2025-2027-syllabus.pdf",
        publisher: "Cambridge University Press & Assessment", retrievedAt: "2026-12-14",
        sections: ["Practical assessment: Paper 3", "Practical procedures: Quantitative analysis", "Titration experiments"],
      },
    },
    investigation: {
      objective: "Use a burette-style titration model to identify an endpoint, compare repeated titres and calculate an unknown alkali concentration using 1:1 stoichiometry.",
      apparatus: [
        { id: "burette", name: "Burette (simulated)" },
        { id: "flask", name: "Conical flask (simulated)" },
        { id: "pipette", name: "Pipette (simulated)" },
        { id: "indicator", name: "Phenolphthalein indicator (simulated)" },
      ],
      safetyControls: [
        { hazard: "Hydrochloric acid and sodium hydroxide can be irritant or corrosive.", control: "This is a screen-based model. Any physical follow-up must use teacher-approved dilute solutions, PPE and supervised laboratory procedures.", severity: "high", required: true },
        { hazard: "Broken glassware during a physical titration.", control: "Use intact clamped glassware under teacher supervision; report breakages and do not handle broken glass.", severity: "moderate", required: true },
      ],
      variables: [
        { id: "base-volume", name: "Volume of alkali added", role: "independent", unit: "mL" },
        { id: "ph", name: "Solution pH", role: "dependent" },
        { id: "acid-concentration", name: "Known acid concentration", role: "controlled", unit: "mol dm⁻³" },
        { id: "acid-volume", name: "Acid volume", role: "controlled", unit: "mL" },
      ],
      procedure: [
        "Read the model conditions and identify the known and unknown concentrations.",
        "Add alkali in larger increments while far from the endpoint and smaller increments near the endpoint.",
        "Record the simulated endpoint titre.",
        "Repeat the model trial and compare titres for concordance.",
        "Use the balanced equation and mole ratio to calculate the unknown concentration.",
      ],
      prerequisites: ["Moles and concentration", "Balanced chemical equations", "Acid–base neutralisation", "Indicator colour changes"],
    },
    simulation: {
      engineId: "strong-acid-strong-base-titration", modelVersion: "strong-acid-strong-base-1-to-1-v1",
      fidelity: "quantitative",
      limitations: ["Ideal dilute solutions at 25 °C", "Strong monoprotic acid and strong monobasic base only", "1:1 stoichiometry", "No activity coefficients, heat effects, glassware uncertainty or physical endpoint overshoot", "Simulated titres are not physical practical evidence"],
      deterministic: true,
    },
    requiredCapabilities: ["quantitative_titration_model", "endpoint_detection", "repeat_readings", "stoichiometric_calculation"],
    expectedArtefactTypes: ["simulated_titration_readings", "titre_series", "concentration_calculation"],
    offline: { supported: true, assetIds: [] },
    assessment: {
      supportedModes: ["guided", "independent"], evidenceTypes: ["simulated_activity", "automated_check"],
      selfAssessmentAllowed: true, teacherReviewRequired: false,
    },
  }],
  "physics.simple-pendulum": [{
    schemaVersion: 1,
    id: "physics.simple-pendulum",
    version: 1,
    title: "The simple pendulum",
    description: "Investigate the relationship between pendulum length and period using a small-angle model and learner-operated timing.",
    status: "published",
    provenance: {
      contentType: "original",
      sourceNotes: [
        "Original Shadecode pendulum model and data-collection workflow.",
        "Mapped to Cambridge International AS & A Level Physics 9702 (2025–2027), practical assessment skills in measurement, data presentation, analysis, conclusions and evaluation, with a linked theoretical context in oscillations.",
        "The SVG is a schematic and the browser stopwatch measures user interaction timing. It is not a physical pendulum or sensor measurement.",
      ],
      originalityNotice: "Not endorsed by or affiliated with Cambridge International Education.",
    },
    curriculum: {
      board: "cambridge", qualificationCode: "9702", level: "AS", subjectCode: "9702",
      syllabusEdition: "2025-2027", topicIds: ["17-oscillations", "practical-assessment"], objectiveIds: ["paper-3-practical-skills", "measurement-and-analysis"],
      source: {
        title: "Cambridge International AS & A Level Physics 9702 syllabus for 2025, 2026 and 2027",
        url: "https://www.cambridgeinternational.org/Images/664565-2025-2027-syllabus.pdf",
        publisher: "Cambridge University Press & Assessment", retrievedAt: "2026-12-14",
        sections: ["Topic 17 Oscillations", "Practical assessment: Paper 3 Advanced Practical Skills"],
      },
    },
    investigation: {
      objective: "Investigate how the length of a simple pendulum relates to its period and estimate gravitational field strength from timing data.",
      apparatus: [
        { id: "string", name: "Light string" }, { id: "bob", name: "Pendulum bob" },
        { id: "stand", name: "Clamp stand and pivot" }, { id: "rule", name: "Metre rule" },
        { id: "stopwatch", name: "Stopwatch" },
      ],
      safetyControls: [
        { hazard: "A falling pendulum bob or clamp stand may cause injury.", control: "Secure the stand and clamp, keep the swing path clear and use a small amplitude under teacher supervision.", severity: "moderate", required: true },
      ],
      variables: [
        { id: "length", name: "Distance from pivot to centre of bob", role: "independent", unit: "m" },
        { id: "period", name: "Period of oscillation", role: "dependent", unit: "s" },
        { id: "bob-mass", name: "Bob mass", role: "controlled", controlMethod: "Use the same bob." },
        { id: "amplitude", name: "Initial angular displacement", role: "controlled", unit: "degrees", controlMethod: "Keep initial displacement small and consistent." },
      ],
      procedure: [
        "Measure length from the pivot to the centre of the bob.",
        "Displace the bob through a small angle and release without pushing.",
        "Time a number of complete oscillations and divide total time by the number of oscillations.",
        "Repeat at several lengths while controlling the bob and initial displacement.",
        "Plot period squared against length and evaluate the trend and sources of uncertainty.",
      ],
      prerequisites: ["Periodic motion", "Time period and frequency", "Graph gradients", "Measurement uncertainty"],
    },
    simulation: {
      engineId: "ideal-simple-pendulum", modelVersion: "ideal-simple-pendulum-small-angle-v1",
      fidelity: "quantitative",
      limitations: ["Small-angle approximation", "Light inextensible string and point-mass bob", "Negligible air resistance and pivot friction", "The schematic does not animate the bob", "Browser stopwatch timing is affected by human reaction time and is not sensor data"],
      deterministic: true,
    },
    requiredCapabilities: ["simple_pendulum_model", "manual_stopwatch", "repeated_measurements", "scatter_plot"],
    expectedArtefactTypes: ["pendulum_reading_table", "period_squared_graph", "gravity_estimate"],
    offline: { supported: true, assetIds: [] },
    assessment: {
      supportedModes: ["guided", "independent"], evidenceTypes: ["simulated_activity", "learner_recorded_measurement"],
      selfAssessmentAllowed: true, teacherReviewRequired: false,
    },
  }],
});

export function resolvePublishedVirtualLabActivity(activityId: string, version: number): VirtualLabActivity | null {
  const versions = PUBLISHED_VIRTUAL_LAB_ACTIVITIES[activityId];
  if (!versions) return null;
  const activity = versions.find(candidate => candidate.version === version);
  return activity && canDiscoverVirtualLabActivity(activity) ? activity : null;
}
