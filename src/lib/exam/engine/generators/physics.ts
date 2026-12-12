import { exactInteger, roundSF } from "../numeric";
import type { QuestionGenerator } from "../types";

const G = 9.81; // Cambridge International uses g = 9.81 m s^-2

function sf3(exact: number, unit: string) {
  const { value, tolerance } = roundSF(exact, 3);
  return { rounded: value, numeric: { exact, tolerance, unit } };
}

export const physicsGenerators: QuestionGenerator[] = [
  {
    id: "physics.suvat-v",
    subject: "Physics",
    topic: "Kinematics",
    keywords: ["kinematics", "motion", "suvat", "velocity", "acceleration", "mechanics", "equations"],
    build(rng) {
      const u = rng.int(0, 20), a = rng.int(1, 5), t = rng.int(2, 10);
      const v = u + a * t;
      return {
        question: `A car accelerates uniformly from ${u} m s⁻¹ at ${a} m s⁻² for ${t} s. Calculate its final speed (m s⁻¹).`,
        numeric: { ...exactInteger(v), unit: "m s^-1" },
        working: ["$v = u + at$", `$v = ${u} + ${a}\\times${t} = ${v}$ m s⁻¹`],
        marks: 2,
        params: { u, a, t },
      };
    },
  },
  {
    id: "physics.suvat-s",
    subject: "Physics",
    topic: "Kinematics",
    keywords: ["kinematics", "motion", "suvat", "displacement", "distance", "acceleration", "mechanics"],
    build(rng) {
      const u = rng.int(0, 15), a = rng.int(1, 6), t = rng.int(2, 9);
      const exact = u * t + 0.5 * a * t * t;
      const { rounded, numeric } = sf3(exact, "m");
      return {
        question: `An object has initial speed ${u} m s⁻¹ and constant acceleration ${a} m s⁻². Calculate the distance travelled in ${t} s, to 3 significant figures (m).`,
        numeric,
        working: ["$s = ut + \\frac{1}{2}at^2$", `$s = ${u}\\times${t} + 0.5\\times${a}\\times${t}^2 = ${rounded}$ m`],
        marks: 2,
        params: { u, a, t },
      };
    },
  },
  {
    id: "physics.newton-second",
    subject: "Physics",
    topic: "Dynamics",
    keywords: ["dynamics", "newton", "force", "forces", "acceleration", "mechanics", "friction", "laws"],
    build(rng) {
      const m = rng.int(2, 20), f = rng.int(5, 15), applied = rng.int(f + 5, f + 80);
      const exact = (applied - f) / m;
      const { rounded, numeric } = sf3(exact, "m s^-2");
      return {
        question: `A ${m} kg block is pulled by a ${applied} N force against a constant frictional force of ${f} N. Calculate its acceleration, to 3 significant figures (m s⁻²).`,
        numeric,
        working: ["Resultant force $= F - f$", `$a = \\frac{F_{net}}{m} = \\frac{${applied - f}}{${m}} = ${rounded}$ m s⁻²`],
        marks: 3,
        params: { m, f, applied },
      };
    },
  },
  {
    id: "physics.kinetic-energy",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["energy", "kinetic", "work", "mechanics"],
    build(rng) {
      const m = rng.int(2, 30), v = rng.int(2, 25);
      const { rounded, numeric } = sf3(0.5 * m * v * v, "J");
      return {
        question: `Calculate the kinetic energy of a ${m} kg object moving at ${v} m s⁻¹, to 3 significant figures (J).`,
        numeric,
        working: ["$E_k = \\frac{1}{2}mv^2$", `$= 0.5\\times${m}\\times${v}^2 = ${rounded}$ J`],
        marks: 2,
        params: { m, v },
      };
    },
  },
  {
    id: "physics.gravitational-pe",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["energy", "potential", "gravitational", "height", "work", "mechanics"],
    build(rng) {
      const m = rng.int(2, 60), h = rng.int(2, 40);
      const { rounded, numeric } = sf3(m * G * h, "J");
      return {
        question: `Calculate the gain in gravitational potential energy when a ${m} kg mass is raised ${h} m. Use g = 9.81 m s⁻² and give 3 significant figures (J).`,
        numeric,
        working: ["$\\Delta E_p = mg\\Delta h$", `$= ${m}\\times9.81\\times${h} = ${rounded}$ J`],
        marks: 2,
        params: { m, h },
      };
    },
  },
  {
    id: "physics.power",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["power", "work", "energy", "watt"],
    build(rng) {
      const work = rng.int(2, 90) * 100, t = rng.int(4, 60);
      const { rounded, numeric } = sf3(work / t, "W");
      return {
        question: `A motor does ${work} J of work in ${t} s. Calculate its power output, to 3 significant figures (W).`,
        numeric,
        working: ["$P = \\frac{W}{t}$", `$= \\frac{${work}}{${t}} = ${rounded}$ W`],
        marks: 2,
        params: { work, t },
      };
    },
  },
  {
    id: "physics.power-from-force-velocity",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["power", "force", "velocity", "work", "energy", "watt", "mechanics"],
    build(rng) {
      const force = rng.int(10, 120);
      const velocity = rng.int(2, 25);
      const exact = force * velocity;
      return {
        question: `A constant force of ${force} N acts in the direction of motion of an object travelling at ${velocity} m s⁻¹. Calculate the power transferred, in W.`,
        numeric: { ...exactInteger(exact), unit: "W" },
        working: ["Power = force × velocity when force and velocity are parallel.", `P = ${force} × ${velocity} = ${exact} W.`],
        marks: 2,
        params: { force, velocity },
      };
    },
  },
  {
    id: "physics.useful-power-efficiency",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["efficiency", "useful power", "input power", "output power", "energy transfer"],
    build(rng) {
      const inputPower = rng.int(2, 20) * 200;
      const efficiency = rng.int(4, 18) * 5;
      const usefulPower = inputPower * efficiency / 100;
      return {
        question: `A motor has an input power of ${inputPower} W and an efficiency of ${efficiency}%. Calculate its useful output power in W.`,
        numeric: exactInteger(usefulPower),
        working: [
          "Efficiency = (useful output power ÷ input power) × 100%.",
          "Rearrange: useful output power = (efficiency ÷ 100) × input power.",
          `= (${efficiency} ÷ 100) × ${inputPower} = ${usefulPower} W.`,
        ],
        marks: 3,
        params: { inputPower, efficiency, usefulPower },
      };
    },
  },
  {
    id: "physics.efficiency-energy",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["efficiency", "useful energy", "input energy", "output energy", "energy transfer", "power"],
    build(rng) {
      const input = rng.int(2, 20) * 100;
      const efficiency = rng.int(5, 18) * 5;
      const useful = input * efficiency / 100;
      return {
        question: `A device receives ${input} J of energy and transfers ${useful} J usefully. Calculate its efficiency as a percentage.`,
        numeric: exactInteger(efficiency),
        working: ["Efficiency = (useful energy output ÷ total energy input) × 100%.", `Efficiency = (${useful} ÷ ${input}) × 100% = ${efficiency}%.`],
        marks: 2,
        params: { input, useful, efficiency },
      };
    },
  },
  {
    id: "physics.energy-conservation",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["energy", "conservation", "transfer", "dissipated", "wasted", "useful", "thermal"],
    build(rng) {
      const input = rng.int(3, 20) * 100;
      const useful = input * rng.int(3, 9) / 10;
      const dissipated = input - useful;
      return {
        question: `A system receives ${input} J of energy. ${useful} J is transferred usefully and the rest is dissipated to the surroundings. Calculate the energy dissipated (J).`,
        numeric: exactInteger(dissipated),
        working: [
          "Energy is conserved: total input energy = useful energy + dissipated energy.",
          `Dissipated energy = input energy − useful energy = ${input} − ${useful} = ${dissipated} J.`,
        ],
        marks: 2,
        params: { input, useful, dissipated },
      };
    },
  },
  {
    id: "physics.elastic-potential-energy",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["elastic", "potential", "energy", "spring", "extension", "stiffness", "mechanics"],
    build(rng) {
      const stiffness = rng.int(80, 600);
      const extension = rng.int(2, 20) / 100;
      const exact = 0.5 * stiffness * extension * extension;
      const { rounded, numeric } = sf3(exact, "J");
      return {
        question: `A spring with force constant ${stiffness} N m⁻¹ is extended by ${extension} m. Calculate the elastic potential energy stored, to 3 significant figures (J).`,
        numeric,
        working: ["Elastic potential energy = ½ × force constant × extension².", `E = 0.5 × ${stiffness} × ${extension}² = ${rounded} J.`],
        marks: 2,
        params: { stiffness, extension, answer: exact },
      };
    },
  },
  {
    id: "physics.work-done",
    subject: "Physics",
    topic: "Work, energy and power",
    keywords: ["work", "energy", "force", "displacement", "joule", "mechanics"],
    build(rng) {
      const force = rng.int(12, 90);
      const distance = rng.int(2, 25) / 2;
      const exact = force * distance;
      return {
        question: `A constant force of ${force} N moves an object ${distance} m in the direction of the force. Calculate the work done (J).`,
        numeric: { exact, tolerance: 1e-8, unit: "J" },
        working: ["Work done = force × displacement in the direction of the force.", `W = ${force} × ${distance} = ${exact} J.`],
        marks: 2,
        params: { force, distance },
      };
    },
  },
  {
    id: "physics.momentum-collision",
    subject: "Physics",
    topic: "Momentum",
    keywords: ["momentum", "collision", "collisions", "conservation", "mechanics"],
    build(rng) {
      const m1 = rng.int(1, 8), u1 = rng.int(3, 15), m2 = rng.int(1, 8);
      const { rounded, numeric } = sf3((m1 * u1) / (m1 + m2), "m s^-1");
      return {
        question: `A ${m1} kg trolley moving at ${u1} m s⁻¹ collides with a stationary ${m2} kg trolley and they stick together. Calculate their common speed, to 3 significant figures (m s⁻¹).`,
        numeric,
        working: ["Momentum is conserved: $m_1u_1 = (m_1 + m_2)v$", `$v = \\frac{${m1}\\times${u1}}{${m1 + m2}} = ${rounded}$ m s⁻¹`],
        marks: 3,
        params: { m1, u1, m2 },
      };
    },
  },
  {
    id: "physics.momentum-opposite-directions",
    subject: "Physics",
    topic: "Momentum",
    keywords: ["momentum", "collision", "opposite directions", "signed velocity", "conservation", "mechanics"],
    build(rng) {
      const m1 = rng.int(2, 8), m2 = rng.int(2, 8);
      const u1 = rng.int(4, 18), u2 = rng.int(2, 12);
      const exact = (m1 * u1 - m2 * u2) / (m1 + m2);
      const { rounded, numeric } = sf3(exact, "m s^-1");
      const direction = exact > 0 ? "to the right" : exact < 0 ? "to the left" : "at rest";
      return {
        question: `Two trolleys move towards each other on a straight track. Trolley A has mass ${m1} kg and velocity +${u1} m s⁻¹ (right is positive). Trolley B has mass ${m2} kg and velocity −${u2} m s⁻¹. They collide and stick together. Calculate their final velocity, including its direction, to 3 significant figures (m s⁻¹). A positive answer means right; a negative answer means left.`,
        numeric,
        working: [
          "Take right as positive and apply conservation of momentum.",
          `m₁u₁ + m₂u₂ = (m₁ + m₂)v.`,
          `v = [(${m1} × ${u1}) + (${m2} × −${u2})] ÷ (${m1} + ${m2}) = ${rounded} m s⁻¹ (${direction}).`,
        ],
        marks: 4,
        params: { m1, m2, u1, u2, direction },
      };
    },
  },
  {
    id: "physics.momentum-two-stage-collisions",
    subject: "Physics",
    topic: "Momentum",
    keywords: ["momentum", "two-stage collision", "successive collisions", "conservation", "inelastic", "mechanics"],
    build(rng) {
      const m1 = rng.int(2, 8), m2 = rng.int(2, 8), m3 = rng.int(2, 8);
      const initialSpeed = rng.int(4, 18);
      const combinedMass = m1 + m2;
      const firstSpeed = (m1 * initialSpeed) / combinedMass;
      const totalMass = combinedMass + m3;
      const exact = (combinedMass * firstSpeed) / totalMass;
      const { rounded, numeric } = sf3(exact, "m s^-1");
      const firstRounded = roundSF(firstSpeed, 3).value;
      return {
        question: `A trolley of mass ${m1} kg moves to the right at ${initialSpeed} m s⁻¹ and collides with a stationary trolley of mass ${m2} kg. They stick together. The combined trolleys then collide with a stationary trolley of mass ${m3} kg and again stick together. Calculate the final speed of all three trolleys, to 3 significant figures (m s⁻¹).`,
        numeric,
        working: [
          "First collision: conserve momentum for the first two trolleys.",
          `v₁ = (${m1} × ${initialSpeed}) ÷ (${m1} + ${m2}) = ${firstRounded} m s⁻¹.`,
          "Second collision: the joined pair collides with the third stationary trolley.",
          `v₂ = [(${m1 + m2}) × v₁] ÷ (${m1 + m2 + m3}) = ${rounded} m s⁻¹.`,
        ],
        marks: 4,
        params: { m1, m2, m3, initialSpeed, combinedMass, firstSpeed, totalMass },
      };
    },
  },
  {
    id: "physics.parallel-resistors",
    subject: "Physics",
    topic: "Electric circuits",
    keywords: ["electricity", "circuit", "circuits", "resistance", "resistor", "resistors", "current", "parallel"],
    build(rng) {
      const r1 = rng.int(2, 40), r2 = rng.int(2, 40);
      const { rounded, numeric } = sf3((r1 * r2) / (r1 + r2), "ohm");
      return {
        question: `Two resistors of ${r1} Ω and ${r2} Ω are connected in parallel. Calculate their combined resistance, to 3 significant figures (Ω).`,
        numeric,
        working: ["$\\frac{1}{R} = \\frac{1}{R_1} + \\frac{1}{R_2}$", `$R = ${rounded}$ Ω`],
        marks: 2,
        params: { r1, r2 },
      };
    },
  },
  {
    id: "physics.charge-current-time",
    subject: "Physics",
    topic: "Electric circuits",
    keywords: ["electricity", "electric current", "charge", "current", "time", "charge carriers", "circuits"],
    build(rng) {
      const current = rng.int(2, 8);
      const time = rng.int(5, 90);
      const charge = current * time;
      return {
        question: `A steady current of ${current} A flows through a conductor for ${time} s. Calculate the charge transferred (C).`,
        numeric: { ...exactInteger(charge), unit: "C" },
        working: ["Use Q = It.", `Q = ${current} × ${time} = ${charge} C.`],
        marks: 2,
        params: { current, time, charge },
      };
    },
  },
  {
    id: "physics.microscopic-current",
    subject: "Physics",
    topic: "Electric circuits",
    keywords: ["electricity", "electric current", "microscopic current", "drift velocity", "number density", "charge carriers", "cross-sectional area", "circuits"],
    build(rng) {
      const numberDensityCoefficient = rng.int(2, 8);
      const areaMm2 = rng.int(1, 5) / 10;
      const driftSpeedMmS = rng.int(1, 9) / 10;
      const exact = numberDensityCoefficient * areaMm2 * driftSpeedMmS * 1.6;
      const { rounded, numeric } = sf3(exact, "A");
      return {
        question: `A metal wire has a charge-carrier number density of ${numberDensityCoefficient} × 10²⁸ m⁻³, a cross-sectional area of ${areaMm2} mm² and a drift speed of ${driftSpeedMmS} mm s⁻¹. Each charge carrier has charge magnitude 1.60 × 10⁻¹⁹ C. Calculate the current in the wire, to 3 significant figures (A).`,
        numeric,
        working: [
          "Use the microscopic current equation I = Anvq.",
          `Convert area: A = ${areaMm2} × 10⁻⁶ m²; convert drift speed: v = ${driftSpeedMmS} × 10⁻³ m s⁻¹.`,
          `I = (${numberDensityCoefficient} × 10²⁸) × (${areaMm2} × 10⁻⁶) × (${driftSpeedMmS} × 10⁻³) × (1.60 × 10⁻¹⁹) = ${rounded} A.`,
        ],
        marks: 3,
        params: { numberDensityCoefficient, areaMm2, driftSpeedMmS, exact },
      };
    },
  },
  {
    id: "physics.ohms-law",
    subject: "Physics",
    topic: "Electric circuits",
    keywords: ["electricity", "circuit", "circuits", "ohm", "current", "voltage", "resistance"],
    build(rng) {
      const v = rng.int(3, 24), r = rng.int(2, 60);
      const { rounded, numeric } = sf3(v / r, "A");
      return {
        question: `A potential difference of ${v} V is applied across a ${r} Ω resistor. Calculate the current, to 3 significant figures (A).`,
        numeric,
        working: ["$I = \\frac{V}{R}$", `$= \\frac{${v}}{${r}} = ${rounded}$ A`],
        marks: 2,
        params: { v, r },
      };
    },
  },
  {
    id: "physics.wave-speed",
    subject: "Physics",
    topic: "Waves",
    keywords: ["waves", "wave", "frequency", "wavelength", "speed"],
    build(rng) {
      const f = rng.int(5, 200) * 10, lambda = rng.int(2, 90) / 10;
      const { rounded, numeric } = sf3(f * lambda, "m s^-1");
      return {
        question: `A wave has frequency ${f} Hz and wavelength ${lambda} m. Calculate its speed, to 3 significant figures (m s⁻¹).`,
        numeric,
        working: ["$v = f\\lambda$", `$= ${f}\\times${lambda} = ${rounded}$ m s⁻¹`],
        marks: 2,
        params: { f, lambda },
      };
    },
  },
  {
    id: "physics.pressure",
    subject: "Physics",
    topic: "Pressure and density",
    keywords: ["pressure", "density", "force", "area", "fluids"],
    build(rng) {
      const f = rng.int(5, 60) * 10, a = rng.int(2, 50) / 100;
      const { rounded, numeric } = sf3(f / a, "Pa");
      return {
        question: `A force of ${f} N acts on an area of ${a} m². Calculate the pressure, to 3 significant figures (Pa).`,
        numeric,
        working: ["$p = \\frac{F}{A}$", `$= \\frac{${f}}{${a}} = ${rounded}$ Pa`],
        marks: 2,
        params: { f, a },
      };
    },
  },
  {
    id: "physics.half-life",
    subject: "Physics",
    topic: "Radioactive decay",
    keywords: ["radioactivity", "radioactive", "decay", "half-life", "half", "nuclear"],
    build(rng) {
      const halfLives = rng.int(2, 5), c = rng.int(3, 40);
      const start = c * 2 ** halfLives;
      const t = rng.int(2, 30);
      return {
        question: `A sample contains ${start} undecayed nuclei. The half-life is ${t} s. How many undecayed nuclei remain after ${halfLives * t} s?`,
        numeric: exactInteger(c),
        working: [`${halfLives * t} s is ${halfLives} half-lives`, `$N = ${start}\\times\\left(\\frac{1}{2}\\right)^{${halfLives}} = ${c}$`],
        marks: 2,
        params: { halfLives, c, start, t },
      };
    },
  },

  {
    id: "physics.density",
    subject: "Physics",
    topic: "Pressure and density",
    keywords: ["density", "mass", "volume", "matter"],
    build(rng) {
      const mass = rng.int(2, 80) * 10;
      const volume = rng.int(2, 20) / 10;
      const exact = mass / volume;
      const { rounded, numeric } = sf3(exact, "kg m^-3");
      return {
        question: `A solid has mass ${mass} kg and volume ${volume} m³. Calculate its density to 3 significant figures (kg m⁻³).`,
        numeric,
        working: ["Density = mass ÷ volume.", `ρ = ${mass} ÷ ${volume} = ${rounded} kg m⁻³.`],
        marks: 2,
        params: { mass, volume },
      };
    },
  },
  {
    id: "physics.acceleration-from-data",
    subject: "Physics",
    topic: "Kinematics",
    keywords: ["kinematics", "motion", "velocity", "time", "acceleration", "data", "gradient"],
    build(rng) {
      const t1 = rng.int(1, 4);
      const interval = rng.int(2, 6);
      const u = rng.int(1, 12);
      const a = rng.int(1, 5);
      const t2 = t1 + interval;
      const v1 = u + a * t1;
      const v2 = u + a * t2;
      return {
        question: `A motion sensor records a velocity of ${v1} m s⁻¹ at ${t1} s and ${v2} m s⁻¹ at ${t2} s. Calculate the acceleration between these readings (m s⁻²).`,
        numeric: exactInteger((v2 - v1) / interval),
        working: [`Acceleration is the gradient of a velocity-time graph.`, `a = (v₂ − v₁)/(t₂ − t₁) = (${v2} − ${v1})/(${t2} − ${t1}) = ${a} m s⁻².`],
        marks: 2,
        params: { t1, t2, v1, v2, a },
      };
    },
  },

  {
    id: "physics.practical-repeat-readings",
    subject: "Physics",
    topic: "Practical skills: uncertainty and measurements",
    keywords: ["practical", "experiment", "repeat", "readings", "range", "uncertainty", "measurement", "precision", "reliability"],
    build(rng) {
      const centre = rng.int(30, 90);
      const spread = rng.int(2, 12) * 2;
      const readings = [centre - spread / 2, centre - 1, centre + 1, centre + spread / 2];
      const exact = (Math.max(...readings) - Math.min(...readings)) / 2;
      const { rounded, numeric } = sf3(exact, "units");
      return {
        question: `A student repeats a measurement four times and obtains ${readings.join(", ")} units. Estimate the absolute uncertainty in the measurement using half the range. Give your answer in units.`,
        numeric,
        working: [
          `Range = highest reading − lowest reading = ${Math.max(...readings)} − ${Math.min(...readings)} = ${spread} units.`,
          `Absolute uncertainty = half the range = ${spread} ÷ 2 = ${rounded} units.`,
        ],
        marks: 2,
        params: { readings: readings.join(","), spread },
      };
    },
  },
  {
    id: "physics.practical-percentage-uncertainty",
    subject: "Physics",
    topic: "Practical skills: uncertainty and measurements",
    keywords: ["practical", "experiment", "uncertainty", "percentage uncertainty", "absolute uncertainty", "measurement", "error", "precision"],
    build(rng) {
      const measured = rng.int(20, 100);
      const absoluteUncertainty = rng.int(1, 5);
      const exact = (absoluteUncertainty / measured) * 100;
      const { rounded, numeric } = sf3(exact, "%");
      return {
        question: `A measured quantity is ${measured} ± ${absoluteUncertainty} units. Calculate the percentage uncertainty to 3 significant figures.`,
        numeric,
        working: [
          "Percentage uncertainty = (absolute uncertainty ÷ measured value) × 100%.",
          `= (${absoluteUncertainty} ÷ ${measured}) × 100% = ${rounded}%.`,
        ],
        marks: 2,
        params: { measured, absoluteUncertainty },
      };
    },
  },
  {
    id: "physics.practical-graph-intercept",
    subject: "Physics",
    topic: "Practical skills: graphs and gradients",
    keywords: ["practical", "experiment", "graph", "intercept", "y-intercept", "gradient", "best fit", "analysis"],
    build(rng) {
      const x1 = rng.int(1, 5);
      const dx = rng.int(3, 8);
      const gradient = rng.int(2, 9);
      const intercept = rng.int(2, 15);
      const x2 = x1 + dx;
      const y1 = gradient * x1 + intercept;
      const y2 = gradient * x2 + intercept;
      return {
        question: `A straight line of best fit on an experimental graph passes through (${x1}, ${y1}) and (${x2}, ${y2}). Its equation is y = mx + c. Calculate the y-intercept, c. The vertical axis is measured in V and the horizontal axis in s. Give your answer with the correct unit.`,
        numeric: { ...exactInteger(intercept), unit: "V" },
        working: [
          "First calculate the gradient, then substitute one point into y = mx + c.",
          `m = (${y2} − ${y1}) ÷ (${x2} − ${x1}) = ${gradient} V s⁻¹.`,
          `c = y − mx = ${y1} − (${gradient} × ${x1}) = ${intercept} V.`,
        ],
        marks: 3,
        params: { x1, x2, y1, y2, gradient, intercept },
      };
    },
  },
  {
    id: "physics.practical-graph-gradient",
    subject: "Physics",
    topic: "Practical skills: graphs and gradients",
    keywords: ["practical", "experiment", "graph", "gradient", "slope", "best fit", "data", "analysis", "plot"],
    build(rng) {
      const x1 = rng.int(1, 5);
      const dx = rng.int(3, 8);
      const gradient = rng.int(2, 9);
      const intercept = rng.int(1, 12);
      const x2 = x1 + dx;
      const y1 = gradient * x1 + intercept;
      const y2 = gradient * x2 + intercept;
      return {
        question: `A straight line of best fit on an experimental graph passes through the points (${x1}, ${y1}) and (${x2}, ${y2}). Calculate its gradient. Include the units if the vertical axis is measured in V and the horizontal axis in s.`,
        numeric: { ...exactInteger(gradient), unit: "V s^-1" },
        working: [
          "Choose two well-separated points on the best-fit line, not necessarily original data points.",
          `Gradient = change in y ÷ change in x = (${y2} − ${y1}) ÷ (${x2} − ${x1}).`,
          `= ${y2 - y1} ÷ ${dx} = ${gradient} V s⁻¹.`,
        ],
        marks: 2,
        params: { x1, x2, y1, y2, dx, gradient, intercept },
      };
    },
  },
  {
    id: "physics.final-velocity-from-impulse",
    subject: "Physics",
    topic: "Momentum",
    keywords: ["impulse", "change in momentum", "final velocity", "momentum"],
    build(rng) {
      const mass = rng.int(2, 10);
      const initial = rng.int(2, 12);
      const impulse = rng.int(1, 8) * 10;
      const exact = initial + impulse / mass;
      const numeric = { exact, tolerance: roundSF(exact, 3).tolerance, unit: "m s^-1" };
      return {
        question: `A ${mass} kg object initially moves to the right at ${initial} m s⁻¹. A resultant impulse of ${impulse} N s acts to the right. Calculate its final velocity, to 3 significant figures (m s⁻¹).`,
        numeric,
        working: ["Impulse equals change in momentum: J = m(v − u).", "Rearrange to v = u + J/m, taking right as positive.", `v = ${initial} + ${impulse} ÷ ${mass} = ${roundSF(exact,3)} m s⁻¹.`],
        marks: 3,
        params: { mass, initial, impulse },
      };
    },
  },
  {
    id: "physics.impulse-from-force-time",
    subject: "Physics",
    topic: "Momentum",
    keywords: ["impulse", "momentum", "force", "time", "change", "mechanics"],
    build(rng) {
      const force = rng.int(20, 180);
      const time = rng.int(2, 20) / 10;
      const exact = force * time;
      const { rounded, numeric } = sf3(exact, "N s");
      return {
        question: `A constant resultant force of ${force} N acts on an object for ${time} s. Calculate the impulse delivered, to 3 significant figures (N s).`,
        numeric,
        working: ["Impulse = force × time interval.", `J = ${force} × ${time} = ${rounded} N s.`],
        marks: 2,
        params: { force, time },
      };
    },
  },
  {
    id: "physics.impulse-trapezoidal-force-time-graph",
    subject: "Physics",
    topic: "Momentum",
    keywords: ["impulse", "force-time graph", "area", "trapezium", "momentum"],
    build(rng) {
      const initialForce = rng.int(2, 12) * 10;
      const finalForce = rng.int(2, 24) * 10;
      const duration = rng.int(2, 15) / 10;
      const exact = ((initialForce + finalForce) / 2) * duration;
      const { rounded, numeric } = sf3(exact, "N s");
      return {
        question: `A resultant force increases uniformly from ${initialForce} N to ${finalForce} N over ${duration} s. The force-time graph is a straight line. Calculate the impulse from the graph, to 3 significant figures (N s).`,
        numeric,
        working: [
          "Impulse is the area under the force-time graph.",
          "For a straight-line change in force, the area is a trapezium: ½(F₁ + F₂)t.",
          `Impulse = ½ × (${initialForce} + ${finalForce}) × ${duration} = ${rounded} N s.`,
        ],
        marks: 3,
        params: { initialForce, finalForce, duration },
      };
    },
  },
  {
    id: "physics.impulse-triangular-force-time-graph",
    subject: "Physics",
    topic: "Momentum",
    keywords: ["impulse", "force-time graph", "area", "triangle", "momentum", "graph"],
    build(rng) {
      const peakForce = rng.int(4, 24) * 10;
      const duration = rng.int(2, 20) / 10;
      const exact = 0.5 * peakForce * duration;
      const { rounded, numeric } = sf3(exact, "N s");
      return {
        question: `A resultant force-time graph is a straight-line triangle: the force rises uniformly from 0 N to ${peakForce} N over ${duration} s, then returns uniformly to 0 N at the end of the interval. Calculate the impulse from the graph (N s), to 3 significant figures.`,
        numeric,
        working: [
          "Impulse is the area under a force-time graph.",
          "The graph is triangular, so use area = ½ × base × perpendicular height.",
          `Impulse = ½ × ${duration} × ${peakForce} = ${rounded} N s.`,
        ],
        marks: 3,
        params: { peakForce, duration },
      };
    },
  },
  {
    id: "physics.impulse-change-in-momentum",
    subject: "Physics",
    topic: "Momentum",
    keywords: ["impulse", "momentum", "change in momentum", "rebound", "collision", "velocity"],
    build(rng) {
      const mass = rng.int(1, 8);
      const initialSpeed = rng.int(2, 15);
      const finalSpeed = rng.int(2, 15);
      const exact = mass * (initialSpeed + finalSpeed);
      const { rounded, numeric } = sf3(exact, "N s");
      return {
        question: `A ball of mass ${mass} kg moves to the right at ${initialSpeed} m s⁻¹. It rebounds to the left at ${finalSpeed} m s⁻¹. Calculate the magnitude of the impulse on the ball (N s).`,
        numeric,
        working: [
          "Take right as positive. The initial velocity is +u and the final velocity is −v.",
          `Change in momentum = m(v − u) = ${mass} × (−${finalSpeed} − ${initialSpeed}) = −${rounded} kg m s⁻¹.`,
          `Impulse magnitude = magnitude of change in momentum = ${rounded} N s.`,
        ],
        marks: 3,
        params: { mass, initialSpeed, finalSpeed },
      };
    },
  },
  {
    id: "physics.hookes-law-spring-constant",
    subject: "Physics",
    topic: "Deformation of solids",
    keywords: ["hooke", "hooks", "law", "spring", "constant", "extension", "force", "stiffness"],
    build(rng) {
      const springConstant = rng.int(1, 10) * 50;
      const extensionMm = rng.int(1, 5) * 20;
      const extension = extensionMm / 1000;
      const force = springConstant * extension;
      return {
        question: `A spring extends by ${extensionMm} mm when a force of ${force} N is applied. Calculate the spring constant, k, in N m⁻¹.`,
        numeric: exactInteger(springConstant),
        working: [
          "Convert the extension into metres before using F = kx.",
          `x = ${extensionMm} ÷ 1000 = ${extension} m.`,
          `k = F ÷ x = ${force} ÷ ${extension} = ${springConstant} N m⁻¹.`,
        ],
        marks: 2,
        params: { force, extension, springConstant },
      };
    },
  },
  {
    id: "physics.centripetal-force",
    subject: "Physics",
    level: "alevel",
    topic: "Circular motion",
    keywords: ["circular motion", "centripetal", "centripetal force", "mass", "speed", "radius", "acceleration"],
    build(rng) {
      const mass = rng.int(1, 5);
      const speed = rng.int(2, 8) * 2;
      const radius = 2 ** rng.int(0, 2);
      const force = mass * speed * speed / radius;
      return {
        question: "A vehicle of mass " + mass + " kg travels at a constant speed of " + speed + " m s⁻¹ around a circular path of radius " + radius + " m. Calculate the resultant centripetal force in newtons.",
        numeric: exactInteger(force),
        working: ["For circular motion, F = mv² ÷ r.", "F = " + mass + " × " + speed + "² ÷ " + radius + ".", "F = " + mass + " × " + (speed * speed) + " ÷ " + radius + " = " + force + " N."],
        marks: 2,
        params: { mass, speed, radius, force },
      };
    },
  },
  {
    id: "physics.equilibrium-moments-beam",
    subject: "Physics",
    level: "alevel",
    topic: "Moments",
    keywords: ["moments", "equilibrium", "balanced beam", "pivot", "clockwise", "anticlockwise", "turning effect"],
    build(rng) {
      const knownForce = rng.int(2, 6) * 20;
      const distanceRatio = rng.pick([0.5, 1.5, 2] as const);
      const unknownDistanceCm = rng.int(2, 6) * 10;
      const knownDistanceCm = unknownDistanceCm * distanceRatio;
      const unknownForce = knownForce * knownDistanceCm / unknownDistanceCm;
      return {
        question: "A horizontal beam is in equilibrium about a pivot. A downward force of " + knownForce + " N acts " + knownDistanceCm + " cm to the left of the pivot. An unknown downward force acts " + unknownDistanceCm + " cm to the right. Calculate the unknown force.",
        numeric: exactInteger(unknownForce),
        working: [
          "For rotational equilibrium, the sum of clockwise moments equals the sum of anticlockwise moments.",
          "Known moment = " + knownForce + " × " + knownDistanceCm + " = " + (knownForce * knownDistanceCm) + " N cm.",
          "Let the unknown force be F. Then F × " + unknownDistanceCm + " = " + (knownForce * knownDistanceCm) + ".",
          "F = (" + knownForce + " × " + knownDistanceCm + ") ÷ " + unknownDistanceCm + " = " + unknownForce + " N.",
        ],
        marks: 3,
        params: { knownForce, knownDistanceCm, unknownDistanceCm, unknownForce },
      };
    },
  },
  {
    id: "physics.specific-heat-capacity-energy",
    subject: "Physics",
    level: "alevel",
    topic: "Temperature",
    keywords: ["specific heat capacity", "thermal energy", "temperature change", "heating", "energy supplied"],
    build(rng) {
      const mass = rng.int(2, 5);
      const specificHeatCapacity = rng.pick([400, 800, 1000] as const);
      const temperatureChange = rng.int(1, 4) * 5;
      const energy = mass * specificHeatCapacity * temperatureChange;
      return {
        question: "A " + mass + " kg metal block has a specific heat capacity of " + specificHeatCapacity + " J kg⁻¹ K⁻¹. Calculate the thermal energy required to raise its temperature by " + temperatureChange + " °C.",
        numeric: exactInteger(energy),
        working: [
          "Use E = mcΔT.",
          "m = " + mass + " kg, c = " + specificHeatCapacity + " J kg⁻¹ K⁻¹ and ΔT = " + temperatureChange + " K.",
          "E = " + mass + " × " + specificHeatCapacity + " × " + temperatureChange + " = " + energy + " J.",
        ],
        marks: 2,
        params: { mass, specificHeatCapacity, temperatureChange, energy },
      };
    },
  },
  {
    id: "physics.specific-latent-heat-energy",
    subject: "Physics",
    level: "alevel",
    topic: "Temperature",
    keywords: ["specific latent heat", "latent heat", "fusion", "vaporisation", "vaporization", "change of state", "thermal energy"],
    build(rng) {
      const mass = rng.int(2, 8) / 10;
      const phase = rng.pick(["fusion", "vaporisation"] as const);
      const specificLatentHeat = phase === "fusion" ? 3.34e5 : 2.26e6;
      const energy = mass * specificLatentHeat;
      return {
        question: `A ${mass} kg sample of a substance changes state by ${phase === "fusion" ? "melting" : "boiling"}. Its specific latent heat is ${specificLatentHeat} J kg⁻¹. Calculate the thermal energy transferred (J).`,
        numeric: exactInteger(energy),
        working: [
          "Use E = mL for a change of state.",
          `m = ${mass} kg and L = ${specificLatentHeat} J kg⁻¹.`,
          `E = mL = ${mass} × ${specificLatentHeat} = ${energy} J.`,
        ],
        marks: 2,
        params: { mass, phase, specificLatentHeat, energy },
      };
    },
  },
  {
    id: "physics.vector-resolution-horizontal",
    subject: "Physics",
    level: "alevel",
    topic: "Scalars and vectors",
    keywords: ["vectors", "resolve", "horizontal component", "components", "force", "cosine"],
    build(rng) {
      const force = rng.int(2, 10) * 5;
      const angle = rng.pick([30, 45, 60] as const);
      const horizontal = force * Math.cos(angle * Math.PI / 180);
      return {
        question: "A force of " + force + " N acts at " + angle + "° above the horizontal. Calculate its horizontal component, giving your answer to 3 significant figures.",
        numeric: { exact: horizontal, tolerance: 0.005, unit: "N" },
        working: [
          "The horizontal component is adjacent to the given angle.",
          "Use Fₓ = F cos θ.",
          "Fₓ = " + force + " × cos " + angle + "° = " + horizontal.toFixed(3) + " N.",
        ],
        marks: 2,
        params: { force, angle, horizontal },
      };
    },
  },
  {
    id: "physics.moment-of-force",
    subject: "Physics",
    topic: "Moments",
    keywords: ["moment", "turning effect", "pivot", "perpendicular distance", "force", "torque"],
    build(rng) {
      const force = rng.int(2, 10) * 5;
      const distanceCm = rng.int(2, 8) * 10;
      const distance = distanceCm / 100;
      const moment = force * distance;
      return {
        question: "A force of " + force + " N acts perpendicular to a spanner at a point " + distanceCm + " cm from the pivot. Calculate the moment of the force about the pivot in N m.",
        numeric: exactInteger(moment),
        working: [
          "Moment = force × perpendicular distance from the pivot.",
          "Convert the distance: " + distanceCm + " cm ÷ 100 = " + distance + " m.",
          "Moment = " + force + " × " + distance + " = " + moment + " N m.",
        ],
        marks: 2,
        params: { force, distanceCm, distance, moment },
      };
    },
  },
  {
    id: "physics.acceleration-from-velocity-time",
    subject: "Physics",
    topic: "Kinematics",
    keywords: ["acceleration", "velocity", "speed", "motion", "kinematics", "change", "time"],
    build(rng) {
      const initial = rng.int(2, 12);
      const final = initial + rng.int(2, 15);
      const time = rng.int(2, 10);
      const acceleration = (final - initial) / time;
      return {
        question: `An object increases its velocity uniformly from ${initial} m s⁻¹ to ${final} m s⁻¹ in ${time} s. Calculate its acceleration in m s⁻².`,
        numeric: exactInteger(acceleration),
        working: [`Acceleration = change in velocity ÷ time.`, `a = (${final} − ${initial}) ÷ ${time} = ${acceleration} m s⁻².`],
        marks: 2,
        params: { initial, final, time, acceleration },
      };
    },
  },

  { id: "physics.derived-absolute-uncertainty", subject: "Physics", topic: "Practical skills: uncertainty and measurements", keywords: ["practical","uncertainty","derived quantity","absolute uncertainty","measurement"], build(rng) {
    const x = rng.int(20,80)/10, y = rng.int(20,80)/10, dx = rng.int(1,5)/10, dy = rng.int(1,5)/10, total = dx + dy;
    return { question: "A quantity q = x + y is calculated from x = " + x + " ± " + dx + " units and y = " + y + " ± " + dy + " units. Calculate the absolute uncertainty in q (units).", numeric: { exact: total, tolerance: 1e-8, unit: "units" }, working: ["For a sum, add absolute uncertainties.", "Δq = Δx + Δy = " + dx + " + " + dy + " = " + total + " units."], marks: 2, params: { x, y, dx, dy, total } }; } },
  { id: "physics.derived-percentage-uncertainty", subject: "Physics", topic: "Practical skills: uncertainty and measurements", keywords: ["practical","uncertainty","derived quantity","percentage uncertainty","measurement"], build(rng) {
    const dx = rng.int(1,5), dy = rng.int(1,5), total = dx + dy;
    return { question: "A derived quantity is calculated by multiplying two measured quantities. Their percentage uncertainties are " + dx + "% and " + dy + "%. Calculate the percentage uncertainty in the derived quantity.", numeric: { exact: total, tolerance: 1e-8, unit: "%" }, working: ["For a product, add percentage uncertainties.", "Percentage uncertainty = " + dx + "% + " + dy + "% = " + total + "%."], marks: 2, params: { dx, dy, total } }; } },
  { id: "physics.hydrostatic-pressure", subject: "Physics", topic: "Pressure and density", keywords: ["pressure","hydrostatic","fluid","liquid","depth","density"], build(rng) {
    const density = rng.pick([800,900,1000,1200]), depth = rng.int(2,15)/10, pressure = density * G * depth, result = sf3(pressure, "Pa");
    return { question: "A point in a liquid of density " + density + " kg m⁻³ is " + depth + " m below the surface. Calculate the increase in pressure, using g = 9.81 m s⁻², to 3 significant figures (Pa).", numeric: result.numeric, working: ["Use Δp = ρgΔh.", "Δp = " + density + " × 9.81 × " + depth + " = " + result.rounded + " Pa."], marks: 2, params: { density, depth, pressure } }; } },
  { id: "physics.upthrust", subject: "Physics", topic: "Pressure and density", keywords: ["upthrust","buoyancy","archimedes","fluid","displaced","volume","density"], build(rng) {
    const density = rng.pick([800,900,1000,1200]), volume = rng.int(2,20)/1000, force = density * G * volume, result = sf3(force, "N");
    return { question: "An object displaces " + volume + " m³ of a liquid with density " + density + " kg m⁻³. Calculate the upthrust using g = 9.81 m s⁻², to 3 significant figures (N).", numeric: result.numeric, working: ["By Archimedes’ principle, upthrust equals the weight of displaced fluid.", "F = ρgV.", "F = " + density + " × 9.81 × " + volume + " = " + result.rounded + " N."], marks: 2, params: { density, volume, force } }; } },
  { id: "physics.electrical-resistivity", subject: "Physics", topic: "Electric circuits", keywords: ["resistivity","resistance","conductor","length","cross-sectional area","electricity"], build(rng) {
    const rho = rng.pick([1,1.5,2,2.5]) * 1e-6, length = rng.int(2,10), area = rng.int(2,10) * 1e-6, resistance = rho * length / area, result = sf3(resistance, "ohm");
    return { question: "A wire has resistivity " + rho.toExponential(2) + " Ω m, length " + length + " m and cross-sectional area " + area.toExponential(2) + " m². Calculate its resistance to 3 significant figures (Ω).", numeric: result.numeric, working: ["Use R = ρL/A.", "R = (" + rho.toExponential(2) + " × " + length + ") ÷ " + area.toExponential(2) + " = " + result.rounded + " Ω."], marks: 2, params: { rho, length, area, resistance } }; } },

  {
    id: "physics.displacement-from-velocity-time-graph",
    subject: "Physics",
    topic: "Kinematics",
    keywords: ["kinematics", "velocity-time graph", "area", "displacement", "graph", "trapezium"],
    build(rng) {
      const v1 = rng.int(1, 6) * 2;
      const v2 = v1 + rng.int(1, 5) * 2;
      const time = rng.int(2, 8);
      const displacement = (v1 + v2) * time / 2;
      return {
        question: "A velocity–time graph is a straight line from " + v1 + " m s⁻¹ at t = 0 s to " + v2 + " m s⁻¹ at t = " + time + " s. Calculate the displacement in this interval (m).",
        numeric: exactInteger(displacement),
        working: ["Displacement is the area under a velocity–time graph.", "The area is a trapezium: s = ½(v₁ + v₂)t.", "s = ½(" + v1 + " + " + v2 + ") × " + time + " = " + displacement + " m."],
        marks: 2,
        params: { v1, v2, time, displacement },
      };
    },
  },
  {
    id: "physics.velocity-from-displacement-time-graph",
    subject: "Physics",
    topic: "Kinematics",
    keywords: ["kinematics", "displacement-time graph", "gradient", "velocity", "graph", "slope"],
    build(rng) {
      const velocity = rng.int(2, 8);
      const t1 = rng.int(1, 4);
      const interval = rng.int(2, 6);
      const s1 = rng.int(0, 10);
      const t2 = t1 + interval;
      const s2 = s1 + velocity * interval;
      return {
        question: "A straight section of a displacement–time graph passes through (" + t1 + " s, " + s1 + " m) and (" + t2 + " s, " + s2 + " m). Calculate the velocity (m s⁻¹).",
        numeric: exactInteger(velocity),
        working: ["Velocity is the gradient of a displacement–time graph.", "v = change in displacement ÷ change in time.", "v = (" + s2 + " − " + s1 + ") ÷ (" + t2 + " − " + t1 + ") = " + velocity + " m s⁻¹."],
        marks: 2,
        params: { velocity, t1, t2, s1, s2, interval },
      };
    },
  },

];