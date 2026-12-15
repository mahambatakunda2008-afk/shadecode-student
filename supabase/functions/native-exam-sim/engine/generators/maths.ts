import { exactInteger, roundSF } from "../numeric.ts";
import type { QuestionGenerator } from "../types.ts";

const signed = (value: number) => (value < 0 ? `- ${Math.abs(value)}` : `+ ${value}`);
const coeff = (value: number, variable: string) => (value === 1 ? variable : value === -1 ? `-${variable}` : `${value}${variable}`);

function polynomial(terms: Array<[number, string]>): string {
  const parts: string[] = [];
  for (const [value, variable] of terms) {
    if (value === 0) continue;
    const body = variable ? coeff(Math.abs(value), variable) : String(Math.abs(value));
    if (!parts.length) parts.push(`${value < 0 ? "-" : ""}${body}`);
    else parts.push(`${value < 0 ? "-" : "+"} ${body}`);
  }
  return parts.join(" ") || "0";
}

export const mathsGenerators: QuestionGenerator[] = [
  {
    id: "maths.linear-equation-brackets",
    subject: "Mathematics", topic: "Algebra",
    keywords: ["algebra", "equations", "linear", "brackets", "solve", "pure 1"],
    build(rng) {
      const a=rng.int(2,6), x=rng.int(-6,6), b=rng.int(-5,5), c=a*(x+b);
      return {question: `Solve ${a}(x ${signed(b)}) = ${c}.`, numeric:exactInteger(x),
        working:[`Divide both sides by ${a}: x ${signed(b)} = ${c/a}.`,`Rearrange to obtain x = ${x}.`],
        marks:2,params:{a,x,b,c} };
    },
  },
  {
    id: "maths.indices-negative-power",
    subject: "Mathematics", topic: "Indices",
    keywords: ["indices", "index", "negative", "powers", "exponent", "pure 1"],
    build(rng) {
      const base=rng.pick([2,3,4,5] as const), power=rng.int(1,4), exact=1/(base**power);
      return {question:`Evaluate ${base}^{-${power}}. Give your answer as a decimal.`,numeric:{exact,tolerance:1e-8},
        working:[`A negative index means take the reciprocal.`,`${base}^{-${power}} = 1/${base}^{${power}} = ${exact}.`],
        marks:2,params:{base,power,answer:exact} };
    },
  },

  {
    id: "maths.quadratic-roots",
    subject: "Mathematics",
    topic: "Quadratic equations",
    keywords: ["quadratic", "quadratics", "equation", "equations", "roots", "factorise", "factorising", "algebra"],
    build(rng) {
      let r1 = rng.int(-9, 8);
      let r2 = rng.int(-9, 9);
      if (r1 === r2) r2 = r1 + rng.int(1, 3);
      const low = Math.min(r1, r2);
      const high = Math.max(r1, r2);
      const b = -(low + high);
      const c = low * high;
      return {
        question: `Solve $x^2 ${b === 0 ? "" : signed(b) + "x "}${c === 0 ? "" : signed(c) + " "}= 0$. Give the larger root.`,
        numeric: exactInteger(high),
        working: [`Factorise: $(x ${signed(-low)})(x ${signed(-high)}) = 0$`, `Roots: $x = ${low}$ and $x = ${high}$`, `Larger root = ${high}`],
        marks: 2,
        params: { low, high, b, c },
      };
    },
  },
  {
    id: "maths.discriminant",
    subject: "Mathematics",
    level: "alevel",
    topic: "Quadratic equations",
    keywords: ["quadratic", "quadratics", "discriminant", "roots", "algebra"],
    build(rng) {
      const a = rng.int(1, 5);
      const b = rng.int(-9, 9);
      const c = rng.int(-9, 9);
      const value = b * b - 4 * a * c;
      return {
        question: `Find the value of the discriminant of $${polynomial([[a, "x^2"], [b, "x"], [c, ""]])} = 0$.`,
        numeric: exactInteger(value),
        working: ["Discriminant $= b^2 - 4ac$", `$= (${b})^2 - 4(${a})(${c}) = ${value}$`],
        marks: 2,
        params: { a, b, c },
      };
    },
  },
  {
    id: "maths.differentiate-at-point",
    subject: "Mathematics",
    level: "alevel",
    topic: "Differentiation",
    keywords: ["differentiation", "differentiate", "calculus", "gradient", "derivative", "derivatives", "tangent", "rate"],
    build(rng) {
      const a = rng.int(1, 4);
      const b = rng.int(-6, 6);
      const c = rng.int(-8, 8);
      const d = rng.int(-9, 9);
      const k = rng.int(-3, 3);
      const value = 3 * a * k * k + 2 * b * k + c;
      return {
        question: `Given $f(x) = ${polynomial([[a, "x^3"], [b, "x^2"], [c, "x"], [d, ""]])}$, find the value of $f'(${k})$.`,
        numeric: exactInteger(value),
        working: [`$f'(x) = ${polynomial([[3 * a, "x^2"], [2 * b, "x"], [c, ""]])}$`, `$f'(${k}) = ${value}$`],
        marks: 3,
        params: { a, b, c, d, k },
      };
    },
  },
  {
    id: "maths.product-rule-linear-factors",
    subject: "Mathematics",
    level: "alevel",
    topic: "Differentiation",
    keywords: ["product rule", "differentiation", "differentiate", "product", "derivative", "gradient"],
    build(rng) {
      const a = rng.int(1, 5);
      const c = rng.int(1, 5);
      const k = rng.int(-3, 3);
      const first = rng.pick([-5, -4, -3, -2, 2, 3, 4, 5] as const);
      const second = rng.pick([-5, -4, -3, -2, 2, 3, 4, 5] as const);
      const b = first - a * k;
      const d = second - c * k;
      const derivative = a * second + c * first;
      const term = (coefficient: number, constant: number) => "(" + coefficient + "x " + (constant < 0 ? "− " + Math.abs(constant) : "+ " + constant) + ")";
      return {
        question: "Given f(x) = " + term(a, b) + term(c, d) + ", find f′(" + k + ").",
        numeric: exactInteger(derivative),
        working: ["Let u = " + term(a, b) + " and v = " + term(c, d) + ".", "Product rule: f′(x) = u′v + uv′.", "u′ = " + a + ", v′ = " + c + ".", "At x = " + k + ": u = " + first + ", v = " + second + ".", "f′(" + k + ") = " + a + " × " + second + " + " + first + " × " + c + " = " + derivative + "."],
        marks: 3,
        params: { a, b, c, d, k, first, second, derivative },
      };
    },
  },
  {
    id: "maths.quotient-rule-linear-functions",
    subject: "Mathematics",
    level: "alevel",
    topic: "Differentiation",
    keywords: ["quotient rule", "differentiation", "differentiate", "quotient", "rational function", "derivative"],
    build(rng) {
      const a = rng.int(1, 5);
      const c = rng.int(1, 5);
      const k = rng.int(-3, 3);
      const numeratorAtPoint = rng.pick([-5, -4, -3, -2, 2, 3, 4, 5] as const);
      const denominatorAtPoint = rng.pick([-1, 1] as const);
      const b = numeratorAtPoint - a * k;
      const d = denominatorAtPoint - c * k;
      const derivative = (a * denominatorAtPoint - c * numeratorAtPoint) / denominatorAtPoint ** 2;
      const numerator = (a * k) + b;
      const denominator = (c * k) + d;
      return {
        question: "Given f(x) = (" + a + "x " + (b < 0 ? "− " + Math.abs(b) : "+ " + b) + ") ÷ (" + c + "x " + (d < 0 ? "− " + Math.abs(d) : "+ " + d) + "), find f′(" + k + ").",
        numeric: { exact: derivative, tolerance: 1e-8 },
        working: [
          "Let u = " + a + "x " + (b < 0 ? "− " + Math.abs(b) : "+ " + b) + " and v = " + c + "x " + (d < 0 ? "− " + Math.abs(d) : "+ " + d) + ".",
          "Quotient rule: f′(x) = (u′v − uv′) ÷ v².",
          "At x = " + k + ": u = " + numerator + ", v = " + denominator + ", u′ = " + a + " and v′ = " + c + ".",
          "f′(" + k + ") = (" + a + " × " + denominator + " − " + numerator + " × " + c + ") ÷ " + denominator + "² = " + derivative + ".",
        ],
        marks: 3,
        params: { a, b, c, d, k, numeratorAtPoint, denominatorAtPoint, derivative },
      };
    },
  },
  {
    id: "maths.chain-rule-power",
    subject: "Mathematics",
    level: "alevel",
    topic: "Differentiation",
    keywords: ["chain rule", "differentiation", "differentiate", "composite", "function", "power", "derivative"],
    build(rng) {
      const a = rng.int(2, 5);
      const k = rng.int(-2, 2);
      const power = rng.int(2, 4);
      const inside = rng.int(2, 4) * (rng.int(0, 1) === 0 ? -1 : 1);
      const b = inside - a * k;
      const derivative = power * a * inside ** (power - 1);
      return {
        question: "Given f(x) = (" + a + "x " + (b < 0 ? "− " + Math.abs(b) : "+ " + b) + ")^" + power + ", find f′(" + k + ").",
        numeric: exactInteger(derivative),
        working: [
          "Let u = " + a + "x " + (b < 0 ? "− " + Math.abs(b) : "+ " + b) + ". Then f(x) = u^" + power + ".",
          "By the chain rule, f′(x) = " + power + "u^" + (power - 1) + " × " + a + ".",
          "At x = " + k + ", u = " + a + "(" + k + ") " + (b < 0 ? "− " + Math.abs(b) : "+ " + b) + " = " + inside + ".",
          "f′(" + k + ") = " + power + " × " + a + " × " + inside + "^" + (power - 1) + " = " + derivative + ".",
        ],
        marks: 3,
        params: { a, b, k, power, inside, derivative },
      };
    },
  },
  {
    id: "maths.definite-integral",
    subject: "Mathematics",
    level: "alevel",
    topic: "Integration",
    keywords: ["integration", "integrate", "integral", "integrals", "calculus", "area", "definite"],
    build(rng) {
      const a = rng.int(1, 4);
      const b = rng.int(1, 5);
      const c = rng.int(1, 6);
      const k = rng.int(1, 4);
      const value = a * k ** 3 + b * k ** 2 + c * k;
      return {
        question: `Evaluate $\\int_0^{${k}} \\left(${3 * a}x^2 + ${2 * b}x + ${c}\\right)\\,dx$.`,
        numeric: exactInteger(value),
        working: [`Antiderivative: $${a}x^3 + ${b}x^2 + ${c}x$`, `Value at ${k} minus value at 0 $= ${value}$`],
        marks: 3,
        params: { a, b, c, k },
      };
    },
  },
  {
    id: "maths.trapezium-rule-estimate",
    subject: "Mathematics",
    level: "alevel",
    topic: "Integration",
    keywords: ["trapezium rule", "trapezoidal rule", "numerical integration", "estimate", "area", "integration"],
    build(rng) {
      const h = rng.int(1, 3);
      const ordinates = Array.from({ length: 5 }, () => rng.int(2, 12));
      const weightedSum = ordinates[0] + ordinates[4] + 2 * (ordinates[1] + ordinates[2] + ordinates[3]);
      const estimate = (h / 2) * weightedSum;
      const rows = ordinates.map((value, index) => "x = " + (index * h) + ", y = " + value);
      return {
        question: "The following values are equally spaced at intervals of " + h + ". Use the trapezium rule with four strips to estimate the area under the curve from x = 0 to x = " + (4 * h) + ".\n" + rows.join("\n") + "\nGive your answer to 3 significant figures.",
        numeric: { exact: estimate, tolerance: Math.max(0.005, Math.abs(estimate) * 0.0005) },
        working: [
          "There are four strips, each of width h = " + h + ".",
          "Trapezium rule: area ≈ (h ÷ 2) × [y₀ + y₄ + 2(y₁ + y₂ + y₃)].",
          "= (" + h + " ÷ 2) × [" + ordinates[0] + " + " + ordinates[4] + " + 2(" + ordinates[1] + " + " + ordinates[2] + " + " + ordinates[3] + ")].",
          "Estimated area = " + estimate + ".",
        ],
        marks: 3,
        params: { h, ordinates: ordinates.join(","), estimate },
      };
    },
  },
  {
    id: "maths.fixed-point-iteration-two-steps",
    subject: "Mathematics",
    level: "alevel",
    topic: "Numerical solution of equations",
    keywords: ["iteration", "iterative formula", "fixed point", "numerical solution", "root", "sequence of approximations"],
    build() {
      const x0 = 1;
      const x1 = Math.sqrt(6);
      const x2 = Math.sqrt(5 + x1);
      return {
        question: "An iterative formula is xₙ₊₁ = √(5 + xₙ), with x₀ = 1. Calculate x₂, giving your answer to 3 decimal places.",
        numeric: { exact: x2, tolerance: 0.0005 },
        working: [
          "Substitute x₀ = 1 into the formula: x₁ = √(5 + 1) = √6 ≈ " + x1.toFixed(6) + ".",
          "Use this unrounded value for the next iteration: x₂ = √(5 + " + x1.toFixed(6) + ") ≈ " + x2.toFixed(6) + ".",
          "To 3 decimal places, x₂ = " + x2.toFixed(3) + ".",
        ],
        marks: 3,
        params: { x0, x1, x2 },
      };
    },
  },
  {
    id: "maths.fixed-point-iteration-root-three-steps",
    subject: "Mathematics",
    level: "alevel",
    topic: "Numerical solution of equations",
    keywords: ["iteration", "iterative formula", "fixed point", "numerical solution", "root", "sequence of approximations"],
    build(rng) {
      const target = rng.pick([2, 3, 5, 6, 7, 10]);
      const x0 = target;
      const iterate = (x: number) => (x + target / x) / 2;
      const x1 = iterate(x0);
      const x2 = iterate(x1);
      const x3 = iterate(x2);
      const formula = "x_{n+1}=\\frac12\\left(x_n+\\frac{" + target + "}{x_n}\\right)";
      return {
        question: "The equation \\(x^2=" + target + "\\) is solved using the iterative formula \\(" + formula + "\\), starting with \\(x_0=" + x0 + "\\). Calculate \\(x_3\\), using unrounded values in your working. Give your answer to 3 decimal places.",
        numeric: { exact: x3, tolerance: 0.0005 },
        working: [
          "Substitute x₀ = " + x0 + ": x₁ = " + x1.toFixed(6) + ".",
          "Use the unrounded value: x₂ = " + x2.toFixed(6) + ".",
          "Repeat once more: x₃ = " + x3.toFixed(6) + ".",
          "Therefore, x₃ = " + x3.toFixed(3) + " to 3 decimal places.",
        ],
        marks: 4,
        params: { target, x0, x1, x2, x3 },
      };
    },
  },
  {
    id: "maths.vector-angle-dot-product",
    subject: "Mathematics",
    level: "alevel",
    topic: "Vectors",
    keywords: ["vectors", "scalar product", "dot product", "angle between vectors", "magnitude", "direction"],
    build(rng) {
      const candidates = [[1, 2], [2, 1], [3, -1], [-2, 3], [4, 1], [1, -3], [-3, -2]] as const;
      const first = rng.pick(candidates);
      const second = rng.pick(candidates.filter(([x, y]) => first[0] * y - first[1] * x !== 0));
      const ax = first[0], ay = first[1], bx = second[0], by = second[1];
      const dot = ax * bx + ay * by;
      const magnitudeA = Math.sqrt(ax * ax + ay * ay);
      const magnitudeB = Math.sqrt(bx * bx + by * by);
      const cosine = dot / (magnitudeA * magnitudeB);
      const angle = Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
      return {
        question: "Given vectors a = " + ax + "i " + (ay < 0 ? "− " + Math.abs(ay) : "+ " + ay) + "j and b = " + bx + "i " + (by < 0 ? "− " + Math.abs(by) : "+ " + by) + "j, calculate the angle between a and b, giving your answer to 1 decimal place.",
        numeric: { exact: angle, tolerance: 0.05, unit: "°" },
        working: [
          "Use the scalar product: a · b = |a||b| cos θ.",
          "a · b = (" + ax + " × " + bx + ") + (" + ay + " × " + by + ") = " + dot + ".",
          "|a| = √(" + ax + "² + " + ay + "²) = " + magnitudeA.toFixed(3) + " and |b| = √(" + bx + "² + " + by + "²) = " + magnitudeB.toFixed(3) + ".",
          "cos θ = " + dot + " ÷ (" + magnitudeA.toFixed(3) + " × " + magnitudeB.toFixed(3) + ").",
          "θ = cos⁻¹(" + cosine.toFixed(5) + ") = " + angle.toFixed(1) + "°.",
        ],
        marks: 4,
        params: { ax, ay, bx, by, dot, magnitudeA, magnitudeB, angle },
      };
    },
  },
  {
    id: "maths.arithmetic-sum",
    subject: "Mathematics",
    level: "alevel",
    topic: "Sequences and series",
    keywords: ["series", "sequence", "sequences", "arithmetic", "progression", "sum"],
    build(rng) {
      const a = rng.int(2, 12);
      const d = rng.int(1, 6);
      const n = rng.int(8, 25);
      const value = (n * (2 * a + (n - 1) * d)) / 2;
      return {
        question: `An arithmetic series has first term ${a} and common difference ${d}. Find the sum of the first ${n} terms.`,
        numeric: exactInteger(value),
        working: ["$S_n = \\frac{n}{2}\\left(2a + (n-1)d\\right)$", `$S_{${n}} = ${value}$`],
        marks: 2,
        params: { a, d, n },
      };
    },
  },
  {
    id: "maths.geometric-infinity",
    subject: "Mathematics",
    level: "alevel",
    topic: "Sequences and series",
    keywords: ["series", "geometric", "progression", "convergent", "convergence", "infinity", "sum"],
    build(rng) {
      const a = rng.int(2, 20);
      const [p, q] = rng.pick([[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5]] as const);
      const { value, tolerance } = roundSF(a / (1 - p / q), 3);
      return {
        question: `A geometric series has first term ${a} and common ratio $\\frac{${p}}{${q}}$. Find the sum to infinity, to 3 significant figures.`,
        numeric: { exact: a / (1 - p / q), tolerance },
        working: ["$S_\\infty = \\frac{a}{1 - r}$", `$= ${value}$`],
        marks: 2,
        params: { a, p, q },
      };
    },
  },
  {
    id: "maths.simultaneous",
    subject: "Mathematics",
    topic: "Simultaneous equations",
    keywords: ["simultaneous", "linear", "equations", "algebra", "elimination", "substitution"],
    build(rng) {
      const x = rng.int(-6, 6);
      const y = rng.int(-6, 6);
      let a1 = rng.int(1, 5), b1 = rng.int(1, 5), a2 = rng.int(1, 5), b2 = -rng.int(1, 5);
      if (a1 * b2 - a2 * b1 === 0) a2 += 1;
      const c1 = a1 * x + b1 * y;
      const c2 = a2 * x + b2 * y;
      return {
        question: `Solve the simultaneous equations $${a1}x + ${b1}y = ${c1}$ and $${a2}x ${signed(b2)}y = ${c2}$. Give the value of $x$.`,
        numeric: exactInteger(x),
        working: ["Eliminate $y$ by matching coefficients and subtracting.", `$x = ${x}$, $y = ${y}$`],
        marks: 3,
        params: { a1, b1, c1, a2, b2, c2, x, y },
      };
    },
  },
  {
    id: "maths.logarithm",
    subject: "Mathematics",
    level: "alevel",
    topic: "Logarithms and exponentials",
    keywords: ["logarithm", "logarithms", "log", "logs", "exponential", "exponentials", "indices", "powers"],
    build(rng) {
      const base = rng.pick([2, 3, 5, 10] as const);
      const n = rng.int(2, base === 10 ? 4 : 5);
      return {
        question: `Evaluate $\\log_{${base}} ${base ** n}$.`,
        numeric: exactInteger(n),
        working: [`$${base}^{${n}} = ${base ** n}$, so $\\log_{${base}} ${base ** n} = ${n}$`],
        marks: 1,
        params: { base, n },
      };
    },
  },
  {
    id: "maths.right-triangle-side",
    subject: "Mathematics",
    topic: "Trigonometry",
    keywords: ["trigonometry", "trigonometric", "triangle", "triangles", "sine", "sin", "cosine", "angles"],
    build(rng) {
      const h = rng.int(5, 20);
      const theta = rng.int(20, 70);
      const exact = h * Math.sin((theta * Math.PI) / 180);
      const { value, tolerance } = roundSF(exact, 3);
      return {
        question: `In a right-angled triangle the hypotenuse is ${h} cm and one angle is ${theta}°. Find the length of the side opposite this angle, to 3 significant figures (cm).`,
        numeric: { exact, tolerance, unit: "cm" },
        working: [`$\\text{opposite} = ${h}\\sin ${theta}^\\circ$`, `$= ${value}$ cm`],
        marks: 2,
        params: { h, theta },
      };
    },
  },
  {
    id: "maths.trig-equation-sine",
    subject: "Mathematics",
    topic: "Trigonometry",
    keywords: ["trigonometry", "trigonometric", "sine", "sin", "equation", "solve", "angles", "pure 1"],
    build(rng) {
      const cases = [
        { theta: 30, value: "0.5" },
        { theta: 45, value: "0.7071" },
        { theta: 60, value: "0.8660" },
      ] as const;
      const selected = rng.pick(cases);
      const answer = 180 - selected.theta;
      return {
        question: `Solve \\(\\sin x = ${selected.value}\\) for \\(0^\\circ \\leq x \\leq 180^\\circ\\). Give the larger solution in degrees.`,
        numeric: exactInteger(answer),
        working: [
          `The acute solution is ${selected.theta}° (use the inverse sine or the exact special-angle value).`,
          `Sine is also positive in the second quadrant, so the other solution is 180° − ${selected.theta}° = ${answer}°.`,
        ],
        marks: 2,
        params: { theta: selected.theta, answer },
      };
    },
  },
  {
    id: "maths.variance",
    subject: "Mathematics",
    topic: "Statistics",
    keywords: ["statistics", "variance", "mean", "data", "pure 3"],
    build(rng) {
      const data = Array.from({ length: 5 }, () => rng.int(2, 12));
      const mean = data.reduce((s, v) => s + v, 0) / data.length;
      const exact = data.reduce((s, v) => s + (v - mean) ** 2, 0) / data.length;
      const { value, tolerance } = roundSF(exact, 3);
      return {
        question: `The data values are ${data.join(", ")}. Calculate the population variance, giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [`Find the mean: ${data.reduce((s,v)=>s+v,0)} ÷ 5 = ${mean}.`, "Variance is the mean of the squared deviations from the mean.", `Variance = Σ(x − mean)² ÷ 5 = ${value}.`],
        marks: 3,
        params: { data: data.join(","), mean },
      };
    },
  },
  {
    id: "maths.mean",
    subject: "Mathematics",
    topic: "Statistics",
    keywords: ["statistics", "mean", "average", "data", "averages"],
    build(rng) {
      const data = Array.from({ length: 6 }, () => rng.int(2, 40));
      const exact = data.reduce((sum, value) => sum + value, 0) / data.length;
      const { value, tolerance } = roundSF(exact, 3);
      return {
        question: `Find the mean of the data set ${data.join(", ")}. Give your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [`Sum $= ${data.reduce((s, v) => s + v, 0)}$`, `Mean $= ${value}$`],
        marks: 1,
        params: { data: data.join(",") },
      };
    },
  },
  {
    id: "maths.binomial-coefficient",
    subject: "Mathematics",
    level: "alevel",
    topic: "Binomial expansion and counting",
    keywords: ["binomial", "combinations", "choose", "probability", "expansion", "permutations"],
    build(rng) {
      const n = rng.int(5, 10);
      const r = rng.int(2, 4);
      let value = 1;
      for (let i = 1; i <= r; i++) value = (value * (n - r + i)) / i;
      return {
        question: `Evaluate $\\binom{${n}}{${r}}$.`,
        numeric: exactInteger(value),
        working: [`$\\binom{${n}}{${r}} = \\frac{${n}!}{${r}!\\,${n - r}!} = ${value}$`],
        marks: 1,
        params: { n, r },
      };
    },
  },
  {
    id: "maths.gradient",
    subject: "Mathematics",
    topic: "Coordinate geometry",
    keywords: ["coordinate", "geometry", "gradient", "line", "lines", "straight", "points"],
    build(rng) {
      const m = rng.int(-5, 5) || 2;
      const dx = rng.int(1, 5);
      const x1 = rng.int(-6, 4);
      const y1 = rng.int(-6, 6);
      return {
        question: `Find the gradient of the line through $A(${x1}, ${y1})$ and $B(${x1 + dx}, ${y1 + m * dx})$.`,
        numeric: exactInteger(m),
        working: ["$m = \\frac{y_2 - y_1}{x_2 - x_1}$", `$= \\frac{${m * dx}}{${dx}} = ${m}$`],
        marks: 1,
        params: { m, dx, x1, y1 },
      };
    },
  },

  {
    id: "maths.median",
    subject: "Mathematics",
    topic: "Statistics",
    keywords: ["statistics", "median", "quartile", "data", "averages"],
    build(rng) {
      const data = Array.from({ length: 7 }, () => rng.int(4, 60));
      const ordered = [...data].sort((a, b) => a - b);
      const value = ordered[3];
      return {
        question: `The data set is ${data.join(", ")}. Find the median.`,
        numeric: exactInteger(value),
        working: [`Arrange in ascending order: ${ordered.join(", ")}`, `There are 7 values, so the median is the 4th value: ${value}.`],
        marks: 2,
        params: { data: data.join(","), ordered: ordered.join(",") },
      };
    },
  },
  {
    id: "maths.independent-probability",
    subject: "Mathematics",
    level: "alevel",
    topic: "A-Level Probability",
    keywords: ["probability", "independent", "events", "statistics"],
    build(rng) {
      const a = rng.int(2, 8), b = rng.int(2, 8);
      const exact = 1 / a * 1 / b;
      const { tolerance } = roundSF(exact, 3);
      return {
        question: `Two independent events have probabilities 1/${a} and 1/${b}. Find the probability that both events occur, giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [`For independent events, P(A and B) = P(A) × P(B).`, `= 1/${a} × 1/${b} = ${(exact).toPrecision(3)}.`],
        marks: 2,
        params: { a, b },
      };
    },
  },

  {
    id: "maths.conditional-probability",
    subject: "Mathematics",
    level: "alevel",
    topic: "A-Level Probability",
    keywords: ["conditional probability", "given that", "intersection", "probability", "events"],
    build(rng) {
      const denominator = rng.int(4, 9);
      const intersection = rng.int(1, denominator - 1);
      const exact = intersection / denominator;
      const { tolerance } = roundSF(exact, 3);
      return {
        question: `Events A and B satisfy P(B) = ${denominator}/10 and P(A ∩ B) = ${intersection}/10. Find P(A | B), giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [
          "Use the conditional probability formula: P(A | B) = P(A ∩ B) / P(B).",
          `= (${intersection}/10) ÷ (${denominator}/10).`,
          `= ${intersection}/${denominator} = ${exact.toPrecision(3)}.`,
        ],
        marks: 3,
        params: { denominator, intersection },
      };
    },
  },
  {
    id: "maths.bayes-theorem",
    subject: "Mathematics",
    level: "alevel",
    topic: "A-Level Probability",
    keywords: ["Bayes theorem", "conditional probability", "tree diagrams", "total probability", "events"],
    build(rng) {
      const prior = rng.int(2, 5);
      const likelihoodA = rng.int(3, 8);
      let likelihoodNotA = rng.int(1, 6);
      while (likelihoodNotA === likelihoodA) likelihoodNotA = rng.int(1, 6);
      const numerator = prior * likelihoodA;
      const denominator = numerator + (10 - prior) * likelihoodNotA;
      const exact = numerator / denominator;
      const { tolerance } = roundSF(exact, 3);
      return {
        question: `A population has two groups, A and not A. P(A) = ${prior}/10. The probability of a positive result is ${likelihoodA}/10 for group A and ${likelihoodNotA}/10 for group not A. A person is selected at random and has a positive result. Find the probability that this person belongs to group A, giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [
          `P(A and positive) = (${prior}/10) × (${likelihoodA}/10) = ${numerator}/100.`,
          `P(positive) = (${numerator}/100) + ((10 − ${prior})/10) × (${likelihoodNotA}/10) = ${denominator}/100.`,
          `By Bayes' theorem, P(A | positive) = P(A and positive) / P(positive).`,
          `= ${numerator}/${denominator} = ${exact.toPrecision(3)}.`,
        ],
        marks: 4,
        params: { prior, likelihoodA, likelihoodNotA, numerator, denominator },
      };
    },
  },
  {
    id: "maths.discrete-random-variable-expectation",
    subject: "Mathematics",
    level: "alevel",
    topic: "Discrete random variables",
    keywords: ["discrete random variable", "expectation", "expected value", "probability distribution"],
    build(rng) {
      const p0 = rng.int(1, 7);
      const p1 = rng.int(1, 8 - p0);
      const p2 = rng.int(1, 9 - p0 - p1);
      const p3 = 10 - p0 - p1 - p2;
      const weightedTotal = p1 + 2 * p2 + 3 * p3;
      const exact = weightedTotal / 10;
      const { tolerance } = roundSF(exact, 3);
      return {
        question: `The discrete random variable X has the following probability distribution:\\n\\n${"x:        0       1       2       3"}\\n${"P(X=x):  " + p0 + "/10    " + p1 + "/10    " + p2 + "/10    " + p3 + "/10"}\\n\\nFind E(X), giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [
          "For a discrete random variable, E(X) = Σ xP(X = x).",
          `= 0 × ${p0}/10 + 1 × ${p1}/10 + 2 × ${p2}/10 + 3 × ${p3}/10.`,
          `= ${weightedTotal}/10 = ${exact.toPrecision(3)}.`,
        ],
        marks: 3,
        params: { p0, p1, p2, p3, weightedTotal },
      };
    },
  },
  {
    id: "maths.discrete-random-variable-variance",
    subject: "Mathematics",
    level: "alevel",
    topic: "Discrete random variables",
    keywords: ["discrete random variable", "variance", "expected value", "probability distribution"],
    build(rng) {
      const p0 = rng.int(1, 7);
      const p1 = rng.int(1, 8 - p0);
      const p2 = rng.int(1, 9 - p0 - p1);
      const p3 = 10 - p0 - p1 - p2;
      const meanNumerator = p1 + 2 * p2 + 3 * p3;
      const secondMomentNumerator = p1 + 4 * p2 + 9 * p3;
      const mean = meanNumerator / 10;
      const secondMoment = secondMomentNumerator / 10;
      const exact = secondMoment - mean * mean;
      const { tolerance } = roundSF(exact, 3);
      return {
        question: `The discrete random variable X takes values 0, 1, 2 and 3 with probabilities ${p0}/10, ${p1}/10, ${p2}/10 and ${p3}/10 respectively. Find Var(X), giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [
          `E(X) = (${p1} + 2 × ${p2} + 3 × ${p3})/10 = ${mean.toPrecision(4)}.`,
          `E(X²) = (${p1} + 4 × ${p2} + 9 × ${p3})/10 = ${secondMoment.toPrecision(4)}.`,
          `Var(X) = E(X²) − [E(X)]² = ${secondMoment.toPrecision(4)} − (${mean.toPrecision(4)})².`,
          `= ${exact.toPrecision(3)} to 3 significant figures.`,
        ],
        marks: 4,
        params: { p0, p1, p2, p3, meanNumerator, secondMomentNumerator },
      };
    },
  },
  {
    id: "maths.coordinate-distance",
    subject: "Mathematics",
    topic: "Coordinate geometry",
    keywords: ["coordinate", "geometry", "distance", "midpoint", "points", "pure 1"],
    build(rng) {
      const x1 = rng.int(-8, 5);
      const y1 = rng.int(-8, 5);
      const dx = rng.int(1, 8);
      const dy = rng.int(1, 8);
      const squared = dx * dx + dy * dy;
      const exact = Math.sqrt(squared);
      const { value, tolerance } = roundSF(exact, 3);
      return {
        question: `Find the distance between the points \\(A(${x1}, ${y1})\\) and \\(B(${x1 + dx}, ${y1 + dy})\\). Give your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [`\\(AB = \\sqrt{(${dx})^2 + (${dy})^2}\\)`, `\\(AB = ${value}\\)`],
        marks: 2,
        params: { x1, y1, dx, dy, squared },
      };
    },
  },
  {
    id: "maths.coordinate-midpoint-x",
    subject: "Mathematics",
    topic: "Coordinate geometry",
    keywords: ["coordinate", "geometry", "midpoint", "mid-point", "points", "pure 1"],
    build(rng) {
      const x1 = rng.int(-8, 4);
      const y1 = rng.int(-8, 4);
      const dx = 2 * rng.int(1, 6);
      const dy = 2 * rng.int(1, 6);
      const x2 = x1 + dx;
      const y2 = y1 + dy;
      const exact = (x1 + x2) / 2;
      return {
        question: `The points A(${x1}, ${y1}) and B(${x2}, ${y2}) are the endpoints of a line segment. Find the x-coordinate of its midpoint.`,
        numeric: exactInteger(exact),
        working: [`The midpoint x-coordinate is (x₁ + x₂) ÷ 2.`, `= (${x1} + ${x2}) ÷ 2 = ${exact}.`],
        marks: 2,
        params: { x1, y1, x2, y2 },
      };
    },
  },
  {
    id: "maths.coordinate-line-intercept",
    subject: "Mathematics",
    topic: "Coordinate geometry",
    keywords: ["coordinate", "geometry", "straight line", "gradient", "intercept", "equation", "pure 1"],
    build(rng) {
      const m = rng.int(-5, 5) || 2;
      const x = rng.int(-6, 6);
      const y = rng.int(-8, 8);
      const c = y - m * x;
      return {
        question: `A straight line has gradient ${m} and passes through \\((${x}, ${y})\\). Find its y-intercept.`,
        numeric: exactInteger(c),
        working: [`Use \\(y = mx + c\\).`, `\\(c = y - mx = ${y} - (${m})(${x}) = ${c}\\)`],
        marks: 2,
        params: { m, x, y, c },
      };
    },
  },
  {
    id: "maths.circular-measure-arc-length",
    subject: "Mathematics",
    topic: "Circular measure",
    keywords: ["circular", "measure", "radians", "radian", "arc", "length", "sector", "pure 1"],
    build(rng) {
      const r = rng.int(3, 15);
      const thetaTenths = rng.int(2, 12);
      const theta = thetaTenths / 10;
      const exact = r * theta;
      const { value, tolerance } = roundSF(exact, 3);
      return {
        question: `A circle has radius ${r} cm. The angle subtended at the centre is ${theta.toFixed(1)} radians. Find the arc length, giving your answer to 3 significant figures (cm).`,
        numeric: { exact, tolerance, unit: "cm" },
        working: [`Use arc length \\(s = r\\theta\\) because the angle is in radians.`, `\\(s = ${r} \\times ${theta.toFixed(1)} = ${value}\\) cm`],
        marks: 2,
        params: { r, thetaTenths },
      };
    },
  },
  {
    id: "maths.circular-measure-sector-area",
    subject: "Mathematics",
    topic: "Circular measure",
    keywords: ["circular", "measure", "radians", "radian", "sector", "area", "pure 1"],
    build(rng) {
      const r = rng.int(3, 15);
      const thetaTenths = rng.int(2, 12);
      const theta = thetaTenths / 10;
      const exact = 0.5 * r * r * theta;
      const { value, tolerance } = roundSF(exact, 3);
      return {
        question: `A sector has radius ${r} cm and angle ${theta.toFixed(1)} radians. Find the area of the sector, giving your answer to 3 significant figures (cm²).`,
        numeric: { exact, tolerance, unit: "cm²" },
        working: [`Use sector area \\(A = \\frac{1}{2}r^2\\theta\\) because the angle is in radians.`, `\\(A = \\frac{1}{2} \\times ${r}^2 \\times ${theta.toFixed(1)} = ${value}\\) cm²`],
        marks: 2,
        params: { r, thetaTenths },
      };
    },
  },


  {
    id: "maths.quadratic-completing-square-minimum",
    subject: "Mathematics",
    topic: "Quadratic equations",
    keywords: ["quadratic", "quadratics", "completing", "complete", "square", "turning", "point", "minimum", "vertex", "pure 1"],
    build(rng) {
      const a = rng.int(1, 4);
      const h = rng.int(-5, 5);
      const k = rng.int(-8, 8);
      const b = -2 * a * h;
      const c = a * h * h + k;
      return {
        question: `The curve has equation \\(y = ${polynomial([[a, "x^2"], [b, "x"], [c, ""]])}\\). Find the minimum value of \\(y\\).`,
        numeric: exactInteger(k),
        working: [
          `Factorise the quadratic terms: \\(y = ${a} (x^2 ${signed(-2 * h)}x) + ${c}\\).`,
          `Complete the square: \\(y = ${a}(x ${signed(-h)})^2 ${signed(k)}\\).`,
          `Since \\(a > 0\\), the square term is non-negative. The minimum value is ${k}.`,
        ],
        marks: 3,
        params: { a, b, c, h, k },
      };
    },
  },
  {
    id: "maths.trig-equation-cosine",
    subject: "Mathematics",
    topic: "Trigonometry",
    keywords: ["trigonometry", "trigonometric", "cosine", "cos", "equation", "solve", "angles", "pure 1"],
    build(rng) {
      const theta = rng.pick([30, 45, 60] as const);
      const answer = 360 - theta;
      const value = theta === 30 ? "0.8660" : theta === 45 ? "0.7071" : "0.5";
      return {
        question: `Solve \\(\\cos x = ${value}\\) for \\(0^\\circ \\leq x \\leq 360^\\circ\\). Give the larger solution in degrees.`,
        numeric: exactInteger(answer),
        working: [
          `The principal solution is ${theta}°.`,
          `Cosine is also positive in the fourth quadrant, so the larger solution is 360° − ${theta}° = ${answer}°.`,
        ],
        marks: 2,
        params: { theta, answer },
      };
    },
  },
  {
    id: "maths.trig-equation-tangent",
    subject: "Mathematics",
    topic: "Trigonometry",
    keywords: ["trigonometry", "trigonometric", "tangent", "tan", "equation", "solve", "angles", "pure 1"],
    build(rng) {
      const theta = rng.pick([30, 45, 60] as const);
      const answer = theta + 180;
      const value = theta === 30 ? "0.5774" : theta === 45 ? "1" : "1.7321";
      return {
        question: `Solve \\(\\tan x = ${value}\\) for \\(0^\\circ \\leq x \\leq 360^\\circ\\). Give the larger solution in degrees.`,
        numeric: exactInteger(answer),
        working: [
          `The principal solution is ${theta}°.`,
          `Tangent has period 180°, so the other solution is ${theta}° + 180° = ${answer}°.`,
        ],
        marks: 2,
        params: { theta, answer },
      };
    },
  },

  {
    id: "maths.sample-standard-deviation",
    subject: "Mathematics", topic: "Statistics",
    keywords: ["statistics", "standard deviation", "sample", "variance", "dispersion"],
    build(rng) {
      const data = Array.from({ length: 5 }, () => rng.int(2, 18));
      const mean = data.reduce((s, v) => s + v, 0) / data.length;
      const sumSquares = data.reduce((s, v) => s + (v - mean) ** 2, 0);
      const exact = Math.sqrt(sumSquares / (data.length - 1));
      const { value, tolerance } = roundSF(exact, 3);
      return {
        question: `The five values ${data.join(", ")} form a sample. Calculate the sample standard deviation, giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance },
        working: [`Find the mean: \\(\\bar{x} = ${mean}\\).`, `Calculate the sum of squared deviations: ${sumSquares}.`, `For a sample, divide by \\(n-1\\): \\sqrt{${sumSquares}/${data.length - 1}} = ${value}.`],
        marks: 3,
        params: { data: data.join(","), mean, sumSquares, answer: exact },
      };
    },
  },

  {
    id: "maths.discrete-frequency-mean",
    subject: "Mathematics",
    topic: "Statistics",
    keywords: ["statistics", "frequency", "discrete", "mean", "average", "table"],
    build(rng) {
      const values = Array.from({ length: 4 }, (_, i) => (i + 1) * rng.int(2, 5));
      const frequencies = Array.from({ length: 4 }, () => rng.int(1, 6));
      const totalFrequency = frequencies.reduce((sum, value) => sum + value, 0);
      const weightedTotal = values.reduce((sum, value, i) => sum + value * frequencies[i], 0);
      const exact = weightedTotal / totalFrequency;
      const { value, tolerance } = roundSF(exact, 3);
      const rows = values.map((x, i) => `| ${x} | ${frequencies[i]} | ${x * frequencies[i]} |`);
      return {
        question: `The table shows a discrete frequency distribution. Calculate the mean, giving your answer to 3 significant figures.\\n\\n| x | Frequency (f) | fx |\\n|---:|---:|---:|\\n${rows.join("\\n")}\\n| Total | ${totalFrequency} | ${weightedTotal} |`,
        numeric: { exact, tolerance },
        working: [`Calculate each product fx and add them: ${weightedTotal}.`, `Add the frequencies: ${totalFrequency}.`, `Mean = Σfx / Σf = ${weightedTotal} / ${totalFrequency} = ${value}.`],
        marks: 3,
        params: { values: values.join(","), frequencies: frequencies.join(","), totalFrequency, weightedTotal, answer: exact },
      };
    },
  },


  {
    id: "maths.complex-multiplication-real-part",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "complex", "imaginary", "real part", "cartesian", "multiplication", "pure 3"],
    build(rng) {
      const a = rng.int(-6, 6) || 2;
      const b = rng.int(-6, 6) || -3;
      const c = rng.int(-6, 6) || 4;
      const d = rng.int(-6, 6) || 5;
      const real = a * c - b * d;
      const imaginary = a * d + b * c;
      return {
        question: `Given \\(z_1 = ${a} ${signed(b)}i\\) and \\(z_2 = ${c} ${signed(d)}i\\), calculate the real part of \\(z_1z_2\\).`,
        numeric: exactInteger(real),
        working: [
          `Expand: \\((${a} ${signed(b)}i)(${c} ${signed(d)}i)\\).`,
          `The real terms are ${a * c} and ${b * d}i². Since \\(i²=-1\\), the real part is ${a * c} - (${b * d}) = ${real}.`,
          `The imaginary part is ${imaginary}i, so \\(z_1z_2=${real}${imaginary < 0 ? " - " : " + "}${Math.abs(imaginary)}i\\).`,
        ],
        marks: 3,
        params: { a, b, c, d, real, imaginary },
      };
    },
  },


  {
    id: "maths.complex-division-real-part",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "complex", "division", "conjugate", "real part", "cartesian", "pure 3"],
    build(rng) {
      const a = rng.int(-7, 7) || 2;
      const b = rng.int(-7, 7) || -3;
      const c = rng.pick([-5, -4, -3, -2, 2, 3, 4, 5] as const);
      const d = rng.pick([-5, -4, -3, -2, 2, 3, 4, 5] as const);
      const denominator = c * c + d * d;
      const numeratorReal = a * c + b * d;
      const numeratorImaginary = b * c - a * d;
      const real = numeratorReal / denominator;
      const imaginary = numeratorImaginary / denominator;
      const rounded = roundSF(real, 3);
      return {
        question: `Given \\(z_1 = ${a} ${signed(b)}i\\) and \\(z_2 = ${c} ${signed(d)}i\\), calculate the real part of \\(z_1/z_2\\), giving your answer to 3 significant figures.`,
        numeric: { exact: real, tolerance: rounded.tolerance },
        working: [
          `Multiply top and bottom by the conjugate \\(${c} ${signed(-d)}i\\).`,
          `The denominator is \\(${c}^2+${d}^2=${denominator}\\).`,
          `The real numerator is \\(${a}(${c})+${b}(${d})=${numeratorReal}\\).`,
          `Therefore the real part is \\(${numeratorReal}/${denominator}=${real}\\), which is ${rounded.value} to 3 significant figures.`,
        ],
        marks: 4,
        params: { a, b, c, d, denominator, numeratorReal, numeratorImaginary, real, imaginary },
      };
    },
  },


  {
    id: "maths.complex-modulus",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "modulus", "absolute value", "cartesian", "pure 3"],
    build(rng) {
      const a = rng.pick([-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6] as const);
      const b = rng.pick([-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6] as const);
      const exact = Math.hypot(a, b);
      const rounded = roundSF(exact, 3);
      return {
        question: `Given \\(z = ${a} ${signed(b)}i\\), calculate the modulus \\(|z|\\), giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `For \\(z=a+bi\\), the modulus is \\(|z|=\\sqrt{a^2+b^2}\\).`,
          `Therefore \\(|z|=\\sqrt{${a}^2+(${b})^2}=\\sqrt{${a*a+b*b}}=${exact}\\).`,
          `To 3 significant figures, \\(|z|=${rounded.value}\\).`,
        ],
        marks: 3,
        params: { a, b, squaredModulus: a * a + b * b, exact },
      };
    },
  },
  {
    id: "maths.complex-argument",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "argument", "argand diagram", "principal argument", "cartesian", "pure 3"],
    build(rng) {
      const a = rng.pick([-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6] as const);
      const b = rng.pick([-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6] as const);
      const exact = Math.atan2(b, a) * 180 / Math.PI;
      const rounded = roundSF(exact, 3);
      const quadrant = a > 0 ? (b > 0 ? "first" : "fourth") : (b > 0 ? "second" : "third");
      return {
        question: `Given \\(z = ${a} ${signed(b)}i\\), find the principal argument \\(\\arg z\\) in degrees, giving your answer to 3 significant figures. Use the interval \\(-180^\\circ < \\arg z \\leq 180^\\circ\\).`,
        numeric: { exact, tolerance: rounded.tolerance, unit: "°" },
        working: [
          `The point representing z is (${a}, ${b}) on the Argand diagram, in the ${quadrant} quadrant.`,
          `The reference angle is \\(\\tan^{-1}(|${b}/${a}|)=${Math.atan(Math.abs(b/a))*180/Math.PI}^\\circ\\).`,
          `Applying the quadrant gives the principal argument \\(\\arg z=${exact}^\\circ\\), or ${rounded.value}° to 3 significant figures.`,
        ],
        marks: 3,
        params: { a, b, quadrant, exact },
      };
    },
  },
  {
    id: "maths.complex-polar-product-modulus",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "polar form", "modulus", "product", "pure 3"],
    build(rng) {
      const r1 = rng.int(2, 6);
      const r2 = rng.int(2, 6);
      const theta1 = rng.pick([-150, -120, -90, -60, -30, 30, 60, 90, 120, 150] as const);
      const theta2 = rng.pick([-150, -120, -90, -60, -30, 30, 60, 90, 120, 150] as const);
      const exact = r1 * r2;
      return {
        question: `Two complex numbers are given in polar form: \\(z_1=${r1}(\\cos ${theta1}^\\circ+i\\sin ${theta1}^\\circ)\\) and \\(z_2=${r2}(\\cos ${theta2}^\\circ+i\\sin ${theta2}^\\circ)\\). Find the modulus of \\(z_1z_2\\).`,
        numeric: exactInteger(exact),
        working: [
          `For a product in polar form, \\(|z_1z_2|=|z_1||z_2|\\).`,
          `Therefore \\(|z_1z_2|=${r1}\\times${r2}=${exact}\\).`,
          `The arguments add to ${theta1 + theta2}°, but the question asks for the modulus.`,
        ],
        marks: 2,
        params: { r1, r2, theta1, theta2, exact },
      };
    },
  },
  {
    id: "maths.complex-polar-quotient-argument",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "polar form", "argument", "division", "quotient", "pure 3"],
    build(rng) {
      const r1 = rng.int(2, 6);
      const r2 = rng.int(2, 6);
      const theta1 = rng.pick([-150, -120, -90, -60, -30, 30, 60, 90, 120, 150] as const);
      const theta2 = rng.pick([-150, -120, -90, -60, -30, 30, 60, 90, 120, 150] as const);
      const raw = theta1 - theta2;
      const exact = ((raw + 180) % 360 + 360) % 360 - 180;
      const principal = exact === -180 ? 180 : exact;
      const rounded = roundSF(principal, 3);
      return {
        question: `Two complex numbers are given in polar form: \\(z_1=${r1}(\\cos ${theta1}^\\circ+i\\sin ${theta1}^\\circ)\\) and \\(z_2=${r2}(\\cos ${theta2}^\\circ+i\\sin ${theta2}^\\circ)\\). Find the principal argument of \\(z_1/z_2\\) in degrees, in the interval \\(-180^\\circ < \\arg z \\leq 180^\\circ\\).`,
        numeric: { exact: principal, tolerance: rounded.tolerance, unit: "°" },
        working: [
          `For division in polar form, subtract the arguments: \\(\\arg(z_1/z_2)=${theta1}^\\circ-(${theta2}^\\circ)=${raw}^\\circ\\).`,
          `Reduce to the principal interval \\(-180^\\circ < \\arg z \\leq 180^\\circ\\): ${principal}°.`,
          `The modulus of the quotient is ${r1}/${r2}=${r1/r2}.`,
        ],
        marks: 3,
        params: { r1, r2, theta1, theta2, raw, exact: principal },
      };
    },
  },
  {
    id: "maths.differential-equation-power",
    subject: "Mathematics",
    level: "alevel",
    topic: "Differential equations",
    keywords: ["differential equations", "integration", "initial condition", "pure 3"],
    build(rng) {
      const power = rng.int(1, 4);
      const integratedCoefficient = rng.int(1, 5);
      const coefficient = integratedCoefficient * (power + 1);
      const constant = rng.int(-8, 8);
      const x = rng.int(1, 4);
      const exact = integratedCoefficient * x ** (power + 1) + constant;
      return {
        question: `A function satisfies \\(\\frac{dy}{dx} = ${coefficient}x^${power}\\) and \\(y=${constant}\\) when \\(x=0\\). Find y when \\(x=${x}\\).`,
        numeric: exactInteger(exact),
        working: [
          `Integrate: \\(y = \\int ${coefficient}x^${power} dx = ${integratedCoefficient}x^${power + 1} + C\\).`,
          `Use \\(y=${constant}\\) at \\(x=0\\), so \\(C=${constant}\\).`,
          `At \\(x=${x}\\): \\(y=${integratedCoefficient}(${x})^${power + 1}+${constant}=${exact}\\).`,
        ],
        marks: 4,
        params: { power, integratedCoefficient, coefficient, constant, x, exact },
      };
    },
  },


  {
    id: "maths.complex-square-root-cartesian",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "square root", "cartesian form", "Argand diagram", "pure 3"],
    build(rng) {
      const u = rng.int(2, 7);
      let v = rng.int(1, 6);
      if (u === v) v = v === 6 ? 5 : v + 1;
      const real = u * u - v * v;
      const imaginary = 2 * u * v;
      const modulus = u * u + v * v;
      return {
        question: `A complex number is \\(z = ${real} ${signed(imaginary)}i\\). Find the real part of the square root of z that has a positive real part and a positive imaginary part.`,
        numeric: exactInteger(u),
        working: [
          `Write \\(\\sqrt{z}=a+bi\\), where \\(a>0\\) and \\(b>0\\). Then \\(a^2-b^2=${real}\\) and \\(2ab=${imaginary}\\).`,
          `Also \\(a^2+b^2=|z|=\\sqrt{${real}^2+${imaginary}^2}=${modulus}\\).`,
          `Adding the two equations gives \\(2a^2=${real}+${modulus}=${2*u*u}\\), so \\(a^2=${u*u}\\) and \\(a=${u}\\).`,
          `The required real part is ${u}.`,
        ],
        marks: 4,
        params: { u, v, real, imaginary, modulus },
      };
    },
  },
  {
    id: "maths.complex-conjugate-root-factor",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "conjugate roots", "polynomial", "quadratic factor", "pure 3"],
    build(rng) {
      const real = rng.int(-5, 5);
      const imaginary = rng.int(1, 6);
      const constant = real * real + imaginary * imaginary;
      const linear = -2 * real;
      return {
        question: `A polynomial with real coefficients has a root \\( ${real} ${signed(imaginary)}i\\). The conjugate root is also a root. Find the constant term of the monic quadratic factor formed by these two roots.`,
        numeric: exactInteger(constant),
        working: [
          `The conjugate root is \\( ${real} ${signed(-imaginary)}i\\).`,
          `The monic quadratic factor is \\((x-(${real}+${imaginary}i))(x-(${real}-${imaginary}i))\\).`,
          `Using difference of two squares: \\(x^2-${2*real}x+(${real}^2+${imaginary}^2)\\).`,
          `The constant term is ${constant}.`,
        ],
        marks: 3,
        params: { real, imaginary, linear, constant },
      };
    },
  },


  {
    id: "maths.integration-by-parts-x-cos",
    subject: "Mathematics",
    level: "alevel",
    topic: "Integration",
    keywords: ["integration", "integration by parts", "trigonometric", "pure 3"],
    build(rng) {
      const k = rng.int(1, 4);
      const upper = Math.PI / (2 * k);
      const exact = upper / k - 1 / (k * k);
      const rounded = roundSF(exact, 3);
      return {
        question: `Evaluate \\(\\int_0^{\\frac{\\pi}{${2*k}}} x\\cos(${k}x)\\,dx\\), giving your answer to 3 significant figures. Angles are in radians.`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `Use integration by parts with \\(u=x\\), \\(dv=\\cos(${k}x)dx\\), so \\(du=dx\\) and \\(v=\\frac{1}{${k}}\\sin(${k}x)\\).`,
          `\\(\\int x\\cos(${k}x)dx=\\frac{x\\sin(${k}x)}{${k}}+\\frac{\\cos(${k}x)}{${k*k}}+C\\).`,
          `At the upper limit, the first term is \\(\\frac{\\pi}{2${k*k}}\\) and the cosine term is 0. At x=0, the cosine term is \\(1/${k*k}\\).`,
          `The definite integral is \\(\\frac{\\pi}{2${k*k}}-\\frac{1}{${k*k}}\\approx ${rounded.value}\\).`,
        ],
        marks: 4,
        params: { k, upper, exact },
      };
    },
  },


  {
    id: "maths.partial-fractions-log-integral",
    subject: "Mathematics",
    level: "alevel",
    topic: "Integration",
    keywords: ["integration", "partial fractions", "logarithms", "pure 3"],
    build(rng) {
      const a = rng.int(1, 4);
      const b = rng.int(1, 4);
      const xCoefficient = a + b;
      const constant = 2 * a + b;
      const exact = a * Math.log(2) + b * Math.log(1.5);
      const rounded = roundSF(exact, 3);
      return {
        question: `Evaluate \\(\\int_0^1 \\frac{${xCoefficient}x+${constant}}{(x+1)(x+2)}\\,dx\\), giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `Resolve into partial fractions: \\(\\frac{${xCoefficient}x+${constant}}{(x+1)(x+2)}=\\frac{A}{x+1}+\\frac{B}{x+2}\\).`,
          `Equating coefficients gives \\(A+B=${xCoefficient}\\) and \\(2A+B=${constant}\\), so \\(A=${a}\\) and \\(B=${b}\\).`,
          `Integrate: \\(\\left[ ${a}\\ln(x+1)+${b}\\ln(x+2)\\right]_0^1\\).`,
          `This is \\( ${a}\\ln 2+${b}\\ln(3/2)\\approx ${rounded.value}\\).`,
        ],
        marks: 5,
        params: { a, b, xCoefficient, constant, exact },
      };
    },
  },


  {
    id: "maths.integration-substitution-power",
    subject: "Mathematics",
    level: "alevel",
    topic: "Integration",
    keywords: ["integration", "substitution", "change of variable", "pure 3"],
    build(rng) {
      const power = rng.int(1, 5);
      const exact = (2 ** (power + 1) - 1) / (power + 1);
      const rounded = roundSF(exact, 3);
      return {
        question: `Evaluate \\(\\int_0^1 2x(1+x^2)^${power}\\,dx\\), using the substitution \\(u=1+x^2\\).`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `Let \\(u=1+x^2\\). Then \\(du=2x\\,dx\\).`,
          `When x=0, u=1; when x=1, u=2. Change both the integrand and the limits:`,
          `\\(\\int_1^2 u^${power}\\,du=\\left[\\frac{u^${power+1}}{${power+1}}\\right]_1^2\\).`,
          `\\(=\\frac{2^${power+1}-1}{${power+1}}\\approx ${rounded.value}\\).`,
        ],
        marks: 4,
        params: { power, exact },
      };
    },
  },
  {
    id: "maths.complex-locus-circle-maximum-modulus",
    subject: "Mathematics",
    level: "alevel",
    topic: "Complex numbers",
    keywords: ["complex numbers", "locus", "Argand diagram", "circle", "modulus", "pure 3"],
    build(rng) {
      const a = rng.int(-4, 4);
      const b = rng.int(-4, 4);
      const radius = rng.int(1, 5);
      const centreDistance = Math.sqrt(a*a+b*b);
      const exact = Math.round((centreDistance+radius)*1000)/1000;
      const rounded = roundSF(centreDistance+radius, 3);
      return {
        question: `On an Argand diagram, the locus of z is given by \\(|z-(${a} ${signed(b)}i)|=${radius}\\). Find the greatest possible value of \\(|z|\\), giving your answer to 3 significant figures.`,
        numeric: { exact: centreDistance+radius, tolerance: rounded.tolerance },
        working: [
          `The locus is a circle with centre \\((${a},${b})\\) and radius ${radius}.`,
          `The distance of the centre from the origin is \\(\\sqrt{${a*a}+${b*b}}=\\sqrt{${a*a+b*b}}\\).`,
          `The greatest distance from the origin occurs at the point on the circle furthest from the origin.`,
          `Hence \\(|z|_{\\max}=\\sqrt{${a*a+b*b}}+${radius}\\approx ${rounded.value}\\).`,
        ],
        marks: 3,
        params: { a, b, radius, centreDistance, exact: centreDistance+radius },
      };
    },
  },


  {
    id: "maths.binomial-exact-probability",
    subject: "Mathematics",
    level: "alevel",
    topic: "Discrete random variables",
    keywords: ["probability", "binomial distribution", "B(n,p)", "discrete random variables", "statistics 1"],
    build(rng) {
      const trials = rng.int(5, 10);
      const numerator = rng.int(1, 4);
      const probability = numerator / 5;
      const successes = rng.int(1, trials - 1);
      let combinations = 1;
      for (let i = 1; i <= successes; i += 1) combinations = combinations * (trials - i + 1) / i;
      const exact = combinations * probability ** successes * (1 - probability) ** (trials - successes);
      const rounded = roundSF(exact, 3);
      return {
        question: `A random variable \\(X\\) has a binomial distribution \\(X\\sim B(${trials},\\frac{${numerator}}{5})\\). Find \\(P(X=${successes})\\), giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `For a binomial distribution, \\(P(X=r)=\\binom{n}{r}p^r(1-p)^{n-r}\\).`,
          `Here \\(n=${trials}\\), \\(r=${successes}\\), and \\(p=\\frac{${numerator}}{5}\\).`,
          `\\(P(X=${successes})=\\binom{${trials}}{${successes}}(\\frac{${numerator}}{5})^${successes}(\\frac{${5-numerator}}{5})^${trials-successes}\\).`,
          `\\(P(X=${successes})\\approx ${rounded.value}\\) to 3 significant figures.`,
        ],
        marks: 3,
        params: { trials, numerator, probability, successes, combinations, exact },
      };
    },
  },


  {
    id: "maths.geometric-first-success",
    subject: "Mathematics",
    level: "alevel",
    topic: "Discrete random variables",
    keywords: ["probability", "geometric distribution", "Geo(p)", "first success", "discrete random variables", "statistics 1"],
    build(rng) {
      const numerator = rng.int(1, 4);
      const probability = numerator / 5;
      const trial = rng.int(2, 6);
      const exact = (1-probability)**(trial-1)*probability;
      const rounded = roundSF(exact, 3);
      return {
        question: `Independent trials each have probability \\(\\frac{${numerator}}{5}\\) of success. Let \\(X\\) be the trial on which the first success occurs. Find \\(P(X=${trial})\\), giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `A geometric distribution models the trial number of the first success. Here \\(p=\\frac{${numerator}}{5}\\).`,
          `For the first success on trial ${trial}, the first ${trial-1} trials must be failures, followed by one success.`,
          `\\(P(X=${trial})=(1-p)^{${trial-1}}p=\\left(\\frac{${5-numerator}}{5}\\right)^{${trial-1}}\\frac{${numerator}}{5}\\).`,
          `\\(P(X=${trial})\\approx ${rounded.value}\\) to 3 significant figures.`,
        ],
        marks: 3,
        params: { numerator, probability, trial, exact },
      };
    },
  },


  {
    id: "maths.normal-upper-tail-quantile",
    subject: "Mathematics",
    level: "alevel",
    topic: "The normal distribution",
    keywords: ["normal distribution", "standardisation", "normal tables", "upper tail", "statistics 1"],
    build(rng) {
      const mean = rng.int(40, 80);
      const standardDeviation = rng.int(3, 8);
      const options = [
        { tail: "10%", z: 1.282 },
        { tail: "5%", z: 1.645 },
        { tail: "1%", z: 2.326 },
      ];
      const selected = options[rng.int(0, options.length - 1)];
      const exact = mean + selected.z * standardDeviation;
      const rounded = roundSF(exact, 3);
      return {
        question: `A random variable \\(X\\) is normally distributed with mean \\(\\mu=${mean}\\) and standard deviation \\(\\sigma=${standardDeviation}\\). Find the value of x such that \\(P(X>x)=${selected.tail}\\). Use the standard normal tables and give your answer to 3 significant figures.`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `Let \\(Z=\\frac{X-\\mu}{\\sigma}\\). The upper-tail probability ${selected.tail} corresponds to \\(z=${selected.z}\\) from the standard normal tables.`,
          `Standardise: \\(\\frac{x-${mean}}{${standardDeviation}}=${selected.z}\\).`,
          `Rearrange: \\(x=${mean}+${selected.z}\\times${standardDeviation}\\).`,
          `Therefore \\(x\\approx ${rounded.value}\\) to 3 significant figures.`,
        ],
        marks: 3,
        params: { mean, standardDeviation, tail: selected.tail, z: selected.z, exact },
      };
    },
  },


  {
    id: "maths.poisson-exact-probability",
    subject: "Mathematics",
    level: "alevel",
    topic: "The Poisson distribution",
    keywords: ["poisson distribution", "Po(lambda)", "probability", "statistics 2", "random events"],
    build(rng) {
      const lambda = rng.int(2, 7);
      const events = rng.int(0, 5);
      let factorial = 1;
      for (let i = 2; i <= events; i += 1) factorial *= i;
      const exact = Math.exp(-lambda) * lambda ** events / factorial;
      const rounded = roundSF(exact, 3);
      return {
        question: `The number of events in a fixed interval is modelled by \\(X\\sim Po(${lambda})\\). Find \\(P(X=${events})\\), giving your answer to 3 significant figures.`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `For a Poisson distribution, \\(P(X=r)=\\frac{e^{-\\lambda}\\lambda^r}{r!}\\).`,
          `Here \\(\\lambda=${lambda}\\) and \\(r=${events}\\). Substitute into the formula:`,
          `\\(P(X=${events})=\\frac{e^{-${lambda}}\\times ${lambda}^{${events}}}{${events}!}\\).`,
          `\\(P(X=${events})\\approx ${rounded.value}\\) to 3 significant figures.`,
        ],
        marks: 3,
        params: { lambda, events, factorial, exact },
      };
    },
  },


  {
    id: "maths.binomial-variance",
    subject: "Mathematics",
    level: "alevel",
    topic: "Discrete random variables",
    keywords: ["binomial distribution", "variance", "B(n,p)", "statistics 1", "expectation"],
    build(rng) {
      const trials = rng.int(6, 15);
      const numerator = rng.int(1, 4);
      const probability = numerator / 5;
      const exact = trials * probability * (1-probability);
      const rounded = roundSF(exact, 3);
      return {
        question: `A random variable \\(X\\) has distribution \\(X\\sim B(${trials},\\frac{${numerator}}{5})\\). Find \\(\\operatorname{Var}(X)\\).`,
        numeric: { exact, tolerance: rounded.tolerance },
        working: [
          `For \\(X\\sim B(n,p)\\), the variance is \\(\\operatorname{Var}(X)=np(1-p)\\).`,
          `Here \\(n=${trials}\\), \\(p=\\frac{${numerator}}{5}\\), and \\(1-p=\\frac{${5-numerator}}{5}\\).`,
          `\\(\\operatorname{Var}(X)=${trials}\\times\\frac{${numerator}}{5}\\times\\frac{${5-numerator}}{5}=${rounded.value}\\).`,
        ],
        marks: 2,
        params: { trials, numerator, probability, exact },
      };
    },
  },



  {
    id: "maths.binomial-normal-continuity-probability",
    subject: "Mathematics",
    level: "alevel",
    topic: "The normal distribution",
    keywords: ["binomial distribution", "normal approximation", "continuity correction", "probability", "statistics 2"],
    build(rng) {
      const trials = 100;
      const probability = 0.5;
      const mean = trials * probability;
      const variance = trials * probability * (1 - probability);
      const standardDeviation = Math.sqrt(variance);
      const options = [
        { boundary: 42, z: -1.5, cumulative: 0.0668, uncorrected: 0.0548, reversed: 0.0446 },
        { boundary: 45, z: -0.9, cumulative: 0.1841, uncorrected: 0.1587, reversed: 0.1357 },
        { boundary: 50, z: 0.1, cumulative: 0.5398, uncorrected: 0.5, reversed: 0.4602 },
        { boundary: 55, z: 1.1, cumulative: 0.8643, uncorrected: 0.8413, reversed: 0.8159 },
        { boundary: 58, z: 1.7, cumulative: 0.9554, uncorrected: 0.9452, reversed: 0.9332 },
      ];
      const selected = options[rng.int(0, options.length - 1)];
      const correctedBoundary = selected.boundary + 0.5;
      const correctedZ = (correctedBoundary - mean) / standardDeviation;
      return {
        question: `A random variable \\(X\\) has distribution \\(X\\sim B(${trials},${probability})\\). Use a normal approximation with a continuity correction to estimate \\(P(X\\leq ${selected.boundary})\\). Use the standard normal table and give your answer to 4 decimal places.`,
        numeric: { exact: selected.cumulative, tolerance: 0.00005 },
        working: [
          `The approximating normal distribution has mean \\(\\mu=np=${mean}\\) and variance \\(np(1-p)=${variance}\\), so \\(\\sigma=${standardDeviation}\\).`,
          `Apply the continuity correction: \\(P(X\\leq ${selected.boundary})\\) becomes \\(P(Y<${correctedBoundary})\\).`,
          `Standardise: \\(z=\\frac{${correctedBoundary}-${mean}}{${standardDeviation}}=${correctedZ.toFixed(2)}\\).`,
          `From the standard normal table, \\(P(Z<${selected.z})=${selected.cumulative}\\). The estimated probability is ${selected.cumulative}.`,
        ],
        marks: 4,
        params: { trials, probability, mean, variance, standardDeviation, boundary: selected.boundary, correctedBoundary, z: selected.z, uncorrectedProbability: selected.uncorrected, reversedCorrectionProbability: selected.reversed, exact: selected.cumulative },
      };
    },
  },

  {
    id: "maths.binomial-normal-continuity-interval",
    subject: "Mathematics",
    level: "alevel",
    topic: "The normal distribution",
    keywords: ["binomial distribution", "normal approximation", "continuity correction", "probability interval", "statistics 2"],
    build(rng) {
      const trials = 100;
      const probability = 0.5;
      const mean = trials * probability;
      const variance = trials * probability * (1 - probability);
      const standardDeviation = Math.sqrt(variance);
      const options = [
        { lower: 45, upper: 55, lowerZ: -1.1, upperZ: 1.1, lowerArea: 0.1357, upperArea: 0.8643, uncorrected: 0.6826, wrongLower: 0.6802 },
        { lower: 48, upper: 54, lowerZ: -0.5, upperZ: 0.9, lowerArea: 0.3085, upperArea: 0.8159, uncorrected: 0.4435, wrongLower: 0.4338 },
        { lower: 42, upper: 58, lowerZ: -1.7, upperZ: 1.7, lowerArea: 0.0446, upperArea: 0.9554, uncorrected: 0.9282, wrongLower: 0.8886 },
        { lower: 46, upper: 53, lowerZ: -0.9, upperZ: 0.7, lowerArea: 0.1841, upperArea: 0.7580, uncorrected: 0.5670, wrongLower: 0.5160 },
        { lower: 47, upper: 56, lowerZ: -0.7, upperZ: 1.3, lowerArea: 0.2420, upperArea: 0.9032, uncorrected: 0.6730, wrongLower: 0.5947 },
      ];
      const selected = options[rng.int(0, options.length - 1)];
      const correctedLower = selected.lower - 0.5;
      const correctedUpper = selected.upper + 0.5;
      const lowerZ = (correctedLower - mean) / standardDeviation;
      const upperZ = (correctedUpper - mean) / standardDeviation;
      const exact = selected.upperArea - selected.lowerArea;
      return {
        question: `A random variable \\(X\\) has distribution \\(X\\sim B(${trials},${probability})\\). Use a normal approximation with a continuity correction to estimate \\(P(${selected.lower}\\leq X\\leq ${selected.upper})\\). Use the standard normal table and give your answer to 4 decimal places.`,
        numeric: { exact, tolerance: 0.00005 },
        working: [
          `The approximating normal distribution has mean \\(\\mu=np=${mean}\\) and standard deviation \\(\\sigma=\\sqrt{np(1-p)}=${standardDeviation}\\).`,
          `Apply both continuity corrections: the interval becomes \\(${correctedLower}<Y<${correctedUpper}\\).`,
          `Standardise: \\(z_1=${lowerZ.toFixed(2)}\\) and \\(z_2=${upperZ.toFixed(2)}\\).`,
          `From the table, \\(P(Z<${selected.upperZ})=${selected.upperArea}\\) and \\(P(Z<${selected.lowerZ})=${selected.lowerArea}\\).`,
          `Subtract the cumulative areas: ${selected.upperArea} − ${selected.lowerArea} = ${exact.toFixed(4)}.`,
        ],
        marks: 4,
        params: { trials, probability, mean, variance, standardDeviation, lower: selected.lower, upper: selected.upper, correctedLower, correctedUpper, lowerZ: selected.lowerZ, upperZ: selected.upperZ, lowerArea: selected.lowerArea, upperArea: selected.upperArea, uncorrectedProbability: selected.uncorrected, wrongLowerCorrectionProbability: selected.wrongLower, exact },
      };
    },
  },

  {
    id: "maths.binomial-normal-continuity-upper-tail",
    subject: "Mathematics",
    level: "alevel",
    topic: "The normal distribution",
    keywords: ["binomial distribution", "normal approximation", "continuity correction", "upper tail", "statistics 2"],
    build(rng) {
      const trials = 100;
      const probability = 0.5;
      const mean = trials * probability;
      const variance = trials * probability * (1 - probability);
      const standardDeviation = Math.sqrt(variance);
      const options = [
        { boundary: 42, z: -1.7, cumulative: 0.0446, uncorrected: 0.0548, reversed: 0.0668 },
        { boundary: 45, z: -1.1, cumulative: 0.1357, uncorrected: 0.1587, reversed: 0.1841 },
        { boundary: 50, z: -0.1, cumulative: 0.4602, uncorrected: 0.5, reversed: 0.5398 },
        { boundary: 55, z: 0.9, cumulative: 0.8159, uncorrected: 0.8413, reversed: 0.8643 },
        { boundary: 58, z: 1.5, cumulative: 0.9332, uncorrected: 0.9452, reversed: 0.9554 },
      ];
      const selected = options[rng.int(0, options.length - 1)];
      const correctedBoundary = selected.boundary - 0.5;
      const z = (correctedBoundary - mean) / standardDeviation;
      const exact = 1 - selected.cumulative;
      return {
        question: `A random variable \\(X\\) has distribution \\(X\\sim B(${trials},${probability})\\). Use a normal approximation with a continuity correction to estimate \\(P(X\\geq ${selected.boundary})\\). Use the standard normal table and give your answer to 4 decimal places.`,
        numeric: { exact, tolerance: 0.00005 },
        working: [
          `The approximating normal distribution has mean \\(\\mu=np=${mean}\\) and standard deviation \\(\\sigma=\\sqrt{np(1-p)}=${standardDeviation}\\).`,
          `For \\(P(X\\geq ${selected.boundary})\\), apply the continuity correction: \\(P(Y>${correctedBoundary})\\).`,
          `Standardise: \\(z=\\frac{${correctedBoundary}-${mean}}{${standardDeviation}}=${z.toFixed(2)}\\).`,
          `The table gives \\(P(Z<${selected.z})=${selected.cumulative}\\). Therefore the required upper-tail probability is \\(1-${selected.cumulative}=${exact.toFixed(4)}\\).`,
        ],
        marks: 4,
        params: { trials, probability, mean, variance, standardDeviation, boundary: selected.boundary, correctedBoundary, z: selected.z, cumulative: selected.cumulative, uncorrectedProbability: selected.uncorrected, reversedCorrectionProbability: selected.reversed, exact },
      };
    },
  },

  {
    id: "maths.sample-proportion-confidence-margin",
    subject: "Mathematics",
    level: "alevel",
    topic: "Sampling and estimation",
    keywords: ["confidence interval", "sample proportion", "population proportion", "large sample", "statistics 2"],
    build(rng) {
      const sampleSize = rng.pick([400, 625, 900, 1600]);
      const sampleProportion = rng.pick([0.2, 0.3, 0.4, 0.6, 0.7, 0.8]);
      const successes = sampleSize * sampleProportion;
      const standardError = Math.sqrt(sampleProportion * (1 - sampleProportion) / sampleSize);
      const criticalValue = 1.96;
      const margin = criticalValue * standardError;
      return {
        question: "In a random sample of " + sampleSize + " people, the sample proportion with a particular characteristic is " + sampleProportion + ". Using the 95% normal critical value 1.96, calculate the margin of error for an approximate confidence interval for the population proportion. Give your answer as a proportion to 3 significant figures.",
        numeric: { exact: margin, tolerance: 0.0005 },
        working: [
          "The estimated standard error is √[p̂(1 − p̂)/n] = √[" + sampleProportion + " × " + (1 - sampleProportion) + " ÷ " + sampleSize + "] = " + standardError.toFixed(6) + ".",
          "The margin of error is 1.96 × standard error = " + margin.toFixed(6) + ".",
          "To 3 significant figures, the margin of error is " + Number(margin.toPrecision(3)) + ".",
        ],
        marks: 3,
        params: { sampleSize, sampleProportion, successes, standardError, criticalValue, margin, exact: margin },
      };
    },
  },
  {
    id: "maths.continuous-pdf-linear-probability",
    subject: "Mathematics",
    level: "alevel",
    topic: "Continuous random variables",
    keywords: ["probability density function", "continuous random variable", "probability", "integration", "statistics 2"],
    build(rng) {
      const lowerOptions = [0.25, 0.5, 0.75, 1];
      const lower = lowerOptions[rng.int(0, lowerOptions.length - 1)];
      const upper = lower + 0.5;
      const normalisingConstant = 0.5;
      const exact = (upper * upper - lower * lower) / 4;
      return {
        question: `A continuous random variable \\(X\\) has probability density function \\(f(x)=kx\\) for \\(0<x<2\\), and \\(f(x)=0\\) otherwise. (i) Find the value of \\(k\\). (ii) Find \\(P(${lower}<X<${upper})\\).`,
        numeric: { exact, tolerance: 0.000001 },
        working: [
          `A probability density function has total area 1: \\(\\int_0^2 kx\\,dx=1\\).`,
          `Thus \\(k[\\frac{x^2}{2}]_0^2=2k=1\\), so \\(k=\\frac12\\).`,
          `The required probability is \\(\\int_{${lower}}^{${upper}}\\frac{x}{2}\\,dx=[\\frac{x^2}{4}]_{${lower}}^{${upper}}=\\frac{${upper}^2-${lower}^2}{4}=${exact}\\).`,
        ],
        marks: 4,
        params: { lower, upper, normalisingConstant, exact },
      };
    },
  },
  {
    id: "maths.continuous-pdf-mean",
    subject: "Mathematics",
    level: "alevel",
    topic: "Continuous random variables",
    keywords: ["probability density function", "mean", "expectation", "continuous random variable", "statistics 2"],
    build() {
      const normalisingConstant = 3;
      const exact = 0.75;
      return {
        question: `A continuous random variable \\(X\\) has probability density function \\(f(x)=3x^2\\) for \\(0<x<1\\), and \\(f(x)=0\\) otherwise. Find \\(E(X)\\).`,
        numeric: { exact, tolerance: 0.000001 },
        working: [
          `For a continuous random variable, \\(E(X)=\\int_{-\\infty}^{\\infty}xf(x)\\,dx\\).`,
          `Here, \\(E(X)=\\int_0^1 3x^3\\,dx=[\\frac{3x^4}{4}]_0^1=\\frac34=0.75\\).`,
        ],
        marks: 3,
        params: { normalisingConstant, exact, secondMoment: 0.6 },
      };
    },
  },
  {
    id: "maths.linear-combination-independent-variance",
    subject: "Mathematics",
    level: "alevel",
    topic: "Linear combinations of random variables",
    keywords: ["linear combinations", "independent random variables", "variance", "statistics 2"],
    build(rng) {
      const coefficientX = rng.pick([2, 3, 4]);
      const coefficientY = rng.pick([2, 3, 5]);
      const varianceX = rng.int(2, 8);
      const varianceY = rng.int(2, 8);
      const exact = coefficientX ** 2 * varianceX + coefficientY ** 2 * varianceY;
      return {
        question: `The independent random variables \\(X\\) and \\(Y\\) have variances \\(\\operatorname{Var}(X)=${varianceX}\\) and \\(\\operatorname{Var}(Y)=${varianceY}\\). Find \\(\\operatorname{Var}(${coefficientX}X-${coefficientY}Y)\\).`,
        numeric: exactInteger(exact),
        working: [
          `For independent random variables, \\(\\operatorname{Var}(aX+bY)=a^2\\operatorname{Var}(X)+b^2\\operatorname{Var}(Y)\\).`,
          `Therefore \\(\\operatorname{Var}(${coefficientX}X-${coefficientY}Y)=${coefficientX}^2( ${varianceX})+(-${coefficientY})^2(${varianceY})\\).`,
          `Hence the variance is ${coefficientX ** 2 * varianceX} + ${coefficientY ** 2 * varianceY} = ${exact}.`,
        ],
        marks: 3,
        params: { coefficientX, coefficientY, varianceX, varianceY, exact },
      };
    },
  },

  {
    id: "maths.sample-mean-standard-error",
    subject: "Mathematics",
    level: "alevel",
    topic: "Sampling and estimation",
    keywords: ["sample mean", "sampling distribution", "standard error", "variance", "statistics 2"],
    build(rng) {
      const populationStandardDeviation = rng.pick([6, 8, 10, 12, 15]);
      const sampleSize = rng.pick([16, 25, 36, 49, 64, 100]);
      const exact = populationStandardDeviation / Math.sqrt(sampleSize);
      return {
        question: `A population has standard deviation \\(\\sigma=${populationStandardDeviation}\\). A random sample of \\(n=${sampleSize}\\) observations is taken. Find the standard deviation of the sampling distribution of the sample mean, \\(\\bar X\\).`,
        numeric: { exact, tolerance: 0.000001 },
        working: [
          `The variance of the sample mean is \\(\\operatorname{Var}(\\bar X)=\\frac{\\sigma^2}{n}\\).`,
          `Therefore its standard deviation is \\(\\frac{\\sigma}{\\sqrt n}=\\frac{${populationStandardDeviation}}{\\sqrt{${sampleSize}}}=${exact}\\).`,
        ],
        marks: 2,
        params: { populationStandardDeviation, sampleSize, varianceOfMean: populationStandardDeviation ** 2 / sampleSize, exact },
      };
    },
  },

  {
    id: "maths.normal-mean-hypothesis-test-statistic",
    subject: "Mathematics",
    level: "alevel",
    topic: "Hypothesis tests",
    keywords: ["hypothesis test", "population mean", "normal distribution", "test statistic", "statistics 2"],
    build(rng) {
      const hypothesisedMean = 50;
      const populationStandardDeviation = rng.pick([8, 10, 12, 16]);
      const sampleSize = rng.pick([64, 100, 144]);
      const standardError = populationStandardDeviation / Math.sqrt(sampleSize);
      const zOptions = [1.5, 1.8, 2.1, 2.4, 2.7];
      const z = rng.pick(zOptions);
      const sampleMean = hypothesisedMean + z * standardError;
      const exact = z;
      return {
        question: `A random sample of \\(n=${sampleSize}\\) observations is taken from a normally distributed population with known standard deviation \\(\\sigma=${populationStandardDeviation}\\). The null hypothesis is \\(H_0:\\mu=${hypothesisedMean}\\). The sample mean is \\(\\bar x=${sampleMean}\\). Calculate the test statistic for testing \\(H_1:\\mu>${hypothesisedMean}\\). Give your answer to 2 decimal places.`,
        numeric: { exact, tolerance: 0.000001 },
        working: [
          `The standard error is \\(\\frac{\\sigma}{\\sqrt n}=\\frac{${populationStandardDeviation}}{\\sqrt{${sampleSize}}}=${standardError}\\).`,
          `The test statistic is \\(z=\\frac{\\bar x-\\mu_0}{\\sigma/\\sqrt n}=\\frac{${sampleMean}-${hypothesisedMean}}{${standardError}}=${z.toFixed(2)}\\).`,
        ],
        marks: 3,
        params: { hypothesisedMean, populationStandardDeviation, sampleSize, standardError, sampleMean, exact },
      };
    },
  },

  {
    id: "maths.binomial-normal-continuity-z",
    subject: "Mathematics",
    level: "alevel",
    topic: "The normal distribution",
    keywords: ["binomial distribution", "normal approximation", "continuity correction", "standardisation", "statistics 2"],
    build(rng) {
      const trials = 100;
      const probability = 0.5;
      const mean = trials * probability;
      const variance = trials * probability * (1 - probability);
      const standardDeviation = Math.sqrt(variance);
      const boundaryOptions = [42, 45, 50, 55, 58];
      const boundary = boundaryOptions[rng.int(0, boundaryOptions.length - 1)];
      const correctedBoundary = boundary + 0.5;
      const exact = (correctedBoundary - mean) / standardDeviation;
      const uncorrectedZ = (boundary - mean) / standardDeviation;
      return {
        question: `A random variable \\(X\\) has distribution \\(X\\sim B(${trials},${probability})\\). It is approximated by a normal distribution. For estimating \\(P(X\\leq ${boundary})\\), apply the continuity correction and calculate the corresponding standardised boundary (z-score). Give your answer to 2 decimal places.`,
        numeric: { exact, tolerance: 0.000001 },
        working: [
          `The normal approximation has mean \\(\\mu=np=${mean}\\) and variance \\(np(1-p)=${variance}\\), so \\(\\sigma=\\sqrt{${variance}}=${standardDeviation}\\).`,
          `For \\(P(X\\leq ${boundary})\\), the continuity-corrected boundary is \\( ${boundary}+0.5=${correctedBoundary}\\).`,
          `Standardise: \\(z=\\frac{${correctedBoundary}-${mean}}{${standardDeviation}}=${exact.toFixed(2)}\\).`,
        ],
        marks: 3,
        params: { trials, probability, mean, variance, standardDeviation, boundary, correctedBoundary, uncorrectedZ, exact },
      };
    },
  },


  {
    id: "maths.normal-below-threshold",
    subject: "Mathematics",
    level: "alevel",
    topic: "The normal distribution",
    keywords: ["normal distribution", "standardisation", "normal tables", "probability", "statistics 1"],
    build(rng) {
      const mean = rng.int(40, 80);
      const standardDeviation = rng.int(3, 8);
      const options = [
        { z: 0.5, probability: 0.6915 },
        { z: 1, probability: 0.8413 },
        { z: 1.5, probability: 0.9332 },
        { z: 2, probability: 0.9772 },
      ];
      const selected = options[rng.int(0, options.length - 1)];
      const threshold = mean + selected.z * standardDeviation;
      return {
        question: `A random variable \\(X\\) is normally distributed with mean \\(\\mu=${mean}\\) and standard deviation \\(\\sigma=${standardDeviation}\\). Using the standard normal tables, find \\(P(X<${threshold})\\). Give your answer to 4 decimal places.`,
        numeric: { exact: selected.probability, tolerance: 0.00005 },
        working: [
          `Standardise the value: \\(z=\\frac{${threshold}-${mean}}{${standardDeviation}}=${selected.z}\\).`,
          `The standard normal table gives \\(P(Z<${selected.z})=${selected.probability}\\).`,
          `Therefore \\(P(X<${threshold})=${selected.probability}\\).`,
        ],
        marks: 3,
        params: { mean, standardDeviation, threshold, z: selected.z, probability: selected.probability },
      };
    },
  },


  {
    id: "maths.normal-between-thresholds",
    subject: "Mathematics",
    level: "alevel",
    topic: "The normal distribution",
    keywords: ["normal distribution", "standardisation", "normal tables", "probability between values", "statistics 1"],
    build(rng) {
      const mean = rng.int(40, 80);
      const standardDeviation = rng.int(3, 8);
      const pairs = [
        { lowerZ: -1, upperZ: 1, lowerArea: 0.1587, upperArea: 0.8413 },
        { lowerZ: -0.5, upperZ: 1, lowerArea: 0.3085, upperArea: 0.8413 },
        { lowerZ: 0, upperZ: 1.5, lowerArea: 0.5, upperArea: 0.9332 },
        { lowerZ: 0.5, upperZ: 2, lowerArea: 0.6915, upperArea: 0.9772 },
        { lowerZ: -1, upperZ: 0.5, lowerArea: 0.1587, upperArea: 0.6915 },
      ];
      const selected = pairs[rng.int(0, pairs.length - 1)];
      const lower = mean + selected.lowerZ * standardDeviation;
      const upper = mean + selected.upperZ * standardDeviation;
      const exact = selected.upperArea - selected.lowerArea;
      return {
        question: `A random variable \\(X\\) is normally distributed with mean \\(\\mu=${mean}\\) and standard deviation \\(\\sigma=${standardDeviation}\\). Find \\(P(${lower}<X<${upper})\\), using the standard normal tables. Give your answer to 4 decimal places.`,
        numeric: { exact, tolerance: 0.00005 },
        working: [
          `Standardise the lower boundary: \\(z_1=\\frac{${lower}-${mean}}{${standardDeviation}}=${selected.lowerZ}\\).`,
          `Standardise the upper boundary: \\(z_2=\\frac{${upper}-${mean}}{${standardDeviation}}=${selected.upperZ}\\).`,
          `From the standard normal table, \\(P(Z<${selected.upperZ})=${selected.upperArea}\\) and \\(P(Z<${selected.lowerZ})=${selected.lowerArea}\\).`,
          `Subtract the lower cumulative area: \\(P(${lower}<X<${upper})=${selected.upperArea}-${selected.lowerArea}=${exact.toFixed(4)}\\).`,
        ],
        marks: 4,
        params: { mean, standardDeviation, lower, upper, lowerZ: selected.lowerZ, upperZ: selected.upperZ, lowerArea: selected.lowerArea, upperArea: selected.upperArea, exact },
      };
    },
  },

];