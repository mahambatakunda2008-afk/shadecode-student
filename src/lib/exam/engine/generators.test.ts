import { describe, expect, it } from "vitest";
import { ALL_GENERATORS, buildEngineExam, formatAnswer, matchGenerators } from "./index";
import { markNumeric } from "./numeric";
import { createRng } from "./rng";
import { AR, formulaMass } from "./generators/chemistry";

const SEEDS = Array.from({ length: 250 }, (_, i) => i * 2654435 + 17);
const near = (a: number, b: number, relative = 1e-9) => expect(Math.abs(a - b)).toBeLessThanOrEqual(Math.abs(b) * relative + 1e-9);
const factorial = (n: number): number => (n <= 1 ? 1 : n * factorial(n - 1));

type P = Record<string, number | string>;
const n = (value: number | string) => Number(value);

/** Independent re-derivations: written differently from the generators so a shared mistake is unlikely. */
const INDEPENDENT: Record<string, (p: P, exact: number) => void> = {
  "maths.linear-equation-brackets": (p,e) => { const a=n(p.a),x=n(p.x),b=n(p.b),c=n(p.c); expect(a*(x+b)).toBe(c); expect((c/a)-b).toBe(e); expect(e).toBe(x); },
  "maths.indices-negative-power": (p,e) => { const base=n(p.base),power=n(p.power); near(1/(base**power),e); near(e,n(p.answer)); expect(e).toBeGreaterThan(0); expect(e).toBeLessThan(1); },

  "maths.coordinate-line-through-two-points": (p,e) => { const x1=n(p.x1),y1=n(p.y1),x2=n(p.x2),y2=n(p.y2),m=(y2-y1)/(x2-x1),c=y1-m*x1; near(m,n(p.m)); near(c,e); near(c,n(p.c)); expect(y1).toBe(m*x1+c); expect(y2).toBe(m*x2+c); },
  "maths.coordinate-parallel-perpendicular": (p,e) => { const m=n(p.m); if(n(p.perpendicular)) near(m*e,-1); else expect(e).toBe(m); expect(e).toBe(n(p.answer)); },
  "maths.coordinate-line-intersection-x": (p,e) => { const m1=n(p.m1),m2=n(p.m2),c1=n(p.c1),c2=n(p.c2),x=n(p.x),y=n(p.y); expect(m1).not.toBe(m2); expect(m1*x+c1).toBe(y); expect(m2*x+c2).toBe(y); near((c2-c1)/(m1-m2),e); },



  "maths.trig-equation-cosine": (p, exact) => {
    const theta=n(p.theta);
    expect([30,45,60]).toContain(theta);
    expect(exact).toBe(360-theta);
    expect(Math.cos(exact*Math.PI/180)).toBeCloseTo(Math.cos(theta*Math.PI/180), 10);
  },
  "maths.trig-equation-tangent": (p, exact) => {
    const theta=n(p.theta);
    expect([30,45,60]).toContain(theta);
    expect(exact).toBe(theta+180);
    expect(Math.tan(exact*Math.PI/180)).toBeCloseTo(Math.tan(theta*Math.PI/180), 10);
    expect(Number.isFinite(exact)).toBe(true);
  },
  "maths.trig-equation-sine": (p, exact) => {
    const theta=n(p.theta);
    expect([30,45,60]).toContain(theta);
    expect(exact).toBe(180-theta);
    expect(Math.sin(exact*Math.PI/180)).toBeCloseTo(Math.sin(theta*Math.PI/180), 10);
    expect(exact).toBe(n(p.answer));
  },
  "maths.coordinate-distance": (p, exact) => {
    const dx = n(p.dx), dy = n(p.dy);
    expect(dx * dx + dy * dy).toBe(n(p.squared));
    near(Math.hypot(dx, dy), exact);
    expect(exact).toBeGreaterThan(0);
  },
  "maths.coordinate-midpoint-x": (p, exact) => {
    const x1=n(p.x1), x2=n(p.x2), y1=n(p.y1), y2=n(p.y2);
    expect(x2).toBeGreaterThan(x1);
    expect(y2).toBeGreaterThan(y1);
    expect((x1 + x2) / 2).toBe(exact);
    expect(Number.isInteger((y1 + y2) / 2)).toBe(true);
  },
  "maths.coordinate-line-intercept": (p, exact) => {
    const m = n(p.m), x = n(p.x), y = n(p.y), c = n(p.c);
    expect(y).toBe(m * x + c);
    expect(exact).toBe(c);
  },
  "maths.quadratic-completing-square-minimum": (p, exact) => {
    const a = n(p.a), h = n(p.h), k = n(p.k), b = n(p.b), c = n(p.c);
    const curve = (x: number) => a * x * x + b * x + c;
    expect(b).toBe(-2 * a * h);
    expect(c).toBe(a * h * h + k);
    expect(curve(h)).toBe(exact);
    expect(curve(h - 1)).toBeGreaterThan(exact);
    expect(curve(h + 1)).toBeGreaterThan(exact);
    expect(exact).toBe(k);
  },
  "maths.circular-measure-arc-length": (p, exact) => {
    const radius = n(p.r), angle = n(p.thetaTenths) / 10;
    near((angle / (2 * Math.PI)) * (2 * Math.PI * radius), exact);
    expect(exact).toBeGreaterThan(0);
  },
  "maths.circular-measure-sector-area": (p, exact) => {
    const radius = n(p.r), angle = n(p.thetaTenths) / 10;
    near((angle / (2 * Math.PI)) * (Math.PI * radius * radius), exact);
    expect(exact).toBeGreaterThan(0);
  },
  "maths.quadratic-roots": (p, exact) => {
    expect(exact).toBe(n(p.high));
    expect(n(p.high) ** 2 + n(p.b) * n(p.high) + n(p.c)).toBe(0);
    expect(n(p.low) ** 2 + n(p.b) * n(p.low) + n(p.c)).toBe(0);
    expect(n(p.high)).toBeGreaterThan(n(p.low));
  },
  "maths.discriminant": (p, exact) => expect(exact).toBe(n(p.b) ** 2 - 4 * n(p.a) * n(p.c)),
  "maths.product-rule-linear-factors": (p, exact) => {
    const x = n(p.k);
    const u = n(p.a) * x + n(p.b);
    const v = n(p.c) * x + n(p.d);
    const independentlyDifferentiated = n(p.a) * v + n(p.c) * u;
    expect(u).toBe(n(p.first));
    expect(v).toBe(n(p.second));
    expect(exact).toBe(independentlyDifferentiated);
    expect(exact).toBe(n(p.derivative));
  },
  "maths.quotient-rule-linear-functions": (p, exact) => {
    const x = n(p.k);
    const u = n(p.a) * x + n(p.b);
    const v = n(p.c) * x + n(p.d);
    expect(v).not.toBe(0);
    const independentlyDifferentiated = (n(p.a) * v - n(p.c) * u) / (v * v);
    expect(u).toBe(n(p.numeratorAtPoint));
    expect(v).toBe(n(p.denominatorAtPoint));
    expect(exact).toBe(independentlyDifferentiated);
    expect(exact).toBe(n(p.derivative));
  },
  "maths.chain-rule-power": (p, exact) => {
    const inside = n(p.a) * n(p.k) + n(p.b);
    const independentlyDifferentiated = n(p.power) * n(p.a) * inside ** (n(p.power) - 1);
    expect(inside).toBe(n(p.inside));
    expect(independentlyDifferentiated).toBe(n(p.derivative));
    expect(exact).toBe(independentlyDifferentiated);
  },
  "maths.differentiate-at-point": (p, exact) => {
    const f = (x: number) => n(p.a) * x ** 3 + n(p.b) * x ** 2 + n(p.c) * x + n(p.d);
    const h = 1e-4;
    expect(Math.abs((f(n(p.k) + h) - f(n(p.k) - h)) / (2 * h) - exact)).toBeLessThan(1e-3);
  },
  "maths.definite-integral": (p, exact) => {
    const g = (x: number) => 3 * n(p.a) * x * x + 2 * n(p.b) * x + n(p.c);
    const k = n(p.k), steps = 2000;
    let sum = g(0) + g(k);
    for (let i = 1; i < steps; i++) sum += g((i * k) / steps) * (i % 2 ? 4 : 2);
    expect(Math.abs((sum * k) / (3 * steps) - exact)).toBeLessThan(1e-6);
  },
  "maths.trapezium-rule-estimate": (p, exact) => {
    const ys = String(p.ordinates).split(",").map(Number);
    expect(ys).toHaveLength(5);
    const h = n(p.h);
    const independentlyEstimated = (h / 2) * (ys[0] + ys[4] + 2 * (ys[1] + ys[2] + ys[3]));
    expect(exact).toBe(independentlyEstimated);
    expect(exact).toBe(n(p.estimate));
  },
  "maths.vector-angle-dot-product": (p, exact) => {
    const ax = n(p.ax), ay = n(p.ay), bx = n(p.bx), by = n(p.by);
    const dot = ax * bx + ay * by;
    const magnitudeA = Math.sqrt(ax * ax + ay * ay);
    const magnitudeB = Math.sqrt(bx * bx + by * by);
    const independentlyCalculatedAngle = Math.acos(dot / (magnitudeA * magnitudeB)) * 180 / Math.PI;
    expect(dot).toBe(n(p.dot));
    near(magnitudeA, n(p.magnitudeA));
    near(magnitudeB, n(p.magnitudeB));
    near(exact, independentlyCalculatedAngle);
    near(exact, n(p.angle));
  },
  "maths.fixed-point-iteration-two-steps": (p, exact) => {
    const x0 = n(p.x0);
    const x1 = Math.sqrt(5 + x0);
    const x2 = Math.sqrt(5 + x1);
    near(x1, n(p.x1));
    near(x2, n(p.x2));
    near(exact, x2);
    expect(exact).not.toBeCloseTo(x1, 3);
  },
  "maths.fixed-point-iteration-root-three-steps": (p, exact) => {
    const target = n(p.target);
    let x = n(p.x0);
    const iterate = (value: number) => (value + target / value) / 2;
    for (let step = 1; step <= 3; step++) {
      x = iterate(x);
      near(x, n(p["x" + step]));
    }
    near(exact, x);
    expect(exact).toBeGreaterThan(0);
  },
  "maths.arithmetic-sum": (p, exact) => {
    let sum = 0;
    for (let i = 0; i < n(p.n); i++) sum += n(p.a) + i * n(p.d);
    expect(exact).toBe(sum);
  },
  "maths.geometric-infinity": (p, exact) => {
    let sum = 0, term = n(p.a);
    for (let i = 0; i < 400; i++) { sum += term; term *= n(p.p) / n(p.q); }
    near(sum, exact, 1e-9);
  },
  "maths.simultaneous": (p, exact) => {
    expect(n(p.a1) * n(p.x) + n(p.b1) * n(p.y)).toBe(n(p.c1));
    expect(n(p.a2) * n(p.x) + n(p.b2) * n(p.y)).toBe(n(p.c2));
    expect(n(p.a1) * n(p.b2) - n(p.a2) * n(p.b1)).not.toBe(0);
    expect(exact).toBe(n(p.x));
  },
  "maths.logarithm": (p, exact) => near(Math.log(n(p.base) ** n(p.n)) / Math.log(n(p.base)), exact, 1e-9),
  "maths.right-triangle-side": (p, exact) => {
    expect(exact).toBeGreaterThan(0);
    expect(exact).toBeLessThan(n(p.h));
    near(Math.hypot(exact, n(p.h) * Math.cos((n(p.theta) * Math.PI) / 180)), n(p.h), 1e-9);
  },
  "maths.median": (p, exact) => {
    const values = String(p.data).split(",").map(Number).sort((a, b) => a - b);
    expect(values[3]).toBe(exact);
  },
  "maths.independent-probability": (p, exact) => near(1 / (n(p.a) * n(p.b)), exact),
  "maths.conditional-probability": (p, exact) => {
    const denominator = n(p.denominator);
    const intersection = n(p.intersection);
    expect(denominator).toBeGreaterThan(intersection);
    expect(intersection).toBeGreaterThan(0);
    near((intersection / 10) / (denominator / 10), exact);
    near(exact, intersection / denominator);
  },
  "maths.bayes-theorem": (p, exact) => {
    const prior = n(p.prior);
    const likelihoodA = n(p.likelihoodA);
    const likelihoodNotA = n(p.likelihoodNotA);
    const numerator = prior * likelihoodA;
    const denominator = numerator + (10 - prior) * likelihoodNotA;
    expect(likelihoodA).not.toBe(likelihoodNotA);
    expect(n(p.numerator)).toBe(numerator);
    expect(n(p.denominator)).toBe(denominator);
    near(exact, numerator / denominator);
    near(exact * denominator, numerator);
  },
  "maths.discrete-random-variable-expectation": (p, exact) => {
    const probabilities = [n(p.p0), n(p.p1), n(p.p2), n(p.p3)];
    expect(probabilities.every(value => value > 0)).toBe(true);
    expect(probabilities.reduce((sum, value) => sum + value, 0)).toBe(10);
    const weightedTotal = probabilities.reduce((sum, probability, value) => sum + value * probability, 0);
    expect(n(p.weightedTotal)).toBe(weightedTotal);
    near(exact, weightedTotal / 10);
  },
  "maths.discrete-random-variable-variance": (p, exact) => {
    const probabilities = [n(p.p0), n(p.p1), n(p.p2), n(p.p3)];
    expect(probabilities.every(value => value > 0)).toBe(true);
    expect(probabilities.reduce((sum, value) => sum + value, 0)).toBe(10);
    const mean = probabilities.reduce((sum, probability, value) => sum + value * probability, 0) / 10;
    const secondMoment = probabilities.reduce((sum, probability, value) => sum + value * value * probability, 0) / 10;
    near(n(p.meanNumerator), mean * 10);
    near(n(p.secondMomentNumerator), secondMoment * 10);
    near(exact, secondMoment - mean * mean);
    expect(exact).toBeGreaterThan(0);
  },
  
  "maths.complex-multiplication-real-part": (p, exact) => {
    const a=n(p.a), b=n(p.b), c=n(p.c), d=n(p.d);
    const realPart = a*c - b*d;
    const imaginaryPart = a*d + b*c;
    expect(realPart).toBe(n(p.real));
    expect(imaginaryPart).toBe(n(p.imaginary));
    expect(exact).toBe(realPart);
    expect(exact).toBe(n(p.real));
  },

  "maths.complex-division-real-part": (p, exact) => {
    const a=n(p.a), b=n(p.b), c=n(p.c), d=n(p.d);
    const denominator=c*c+d*d;
    const realNumerator=a*c+b*d;
    const imaginaryNumerator=b*c-a*d;
    near(realNumerator/denominator, exact);
    near(imaginaryNumerator/denominator, n(p.imaginary));
    near(exact, n(p.real));
    expect(denominator).toBeGreaterThan(0);
    expect(denominator).toBe(n(p.denominator));
  },

  "maths.complex-modulus": (p, exact) => {
    const a = n(p.a), b = n(p.b);
    const squared = a * a + b * b;
    expect(squared).toBe(n(p.squaredModulus));
    near(Math.sqrt(squared), exact);
    near(exact, Math.hypot(a, b));
    expect(exact).toBe(n(p.exact));
  },
  "maths.complex-argument": (p, exact) => {
    const a = n(p.a), b = n(p.b);
    const independentlyCalculated = Math.atan2(b, a) * 180 / Math.PI;
    near(exact, independentlyCalculated);
    near(exact, n(p.exact));
    expect(n(p.a) * n(p.b)).not.toBe(0);
    expect(exact).toBeGreaterThan(-180);
    expect(exact).toBeLessThanOrEqual(180);
  },











  "maths.normal-between-thresholds": (p, exact) => {
    const mean=n(p.mean), sd=n(p.standardDeviation);
    const lowerZ=n(p.lowerZ), upperZ=n(p.upperZ);
    const lowerArea=n(p.lowerArea), upperArea=n(p.upperArea);
    const cdf: Record<number,number> = {"-1":0.1587,"-0.5":0.3085,"0":0.5,"0.5":0.6915,"1":0.8413,"1.5":0.9332,"2":0.9772};
    near((n(p.lower)-mean)/sd,lowerZ);
    near((n(p.upper)-mean)/sd,upperZ);
    expect(lowerZ).toBeLessThan(upperZ);
    expect(cdf[lowerZ]).toBe(lowerArea);
    expect(cdf[upperZ]).toBe(upperArea);
    expect(upperArea-lowerArea).toBeCloseTo(exact,10);
    expect(n(p.exact)).toBeCloseTo(exact,10);
  },
  
  "maths.binomial-normal-continuity-probability": (p, exact) => {
    const trials=n(p.trials), probability=n(p.probability), boundary=n(p.boundary);
    const mean=trials*probability;
    const variance=trials*probability*(1-probability);
    const sd=Math.sqrt(variance);
    const correctedBoundary=boundary+0.5;
    const z=(correctedBoundary-mean)/sd;
    const cdf: Record<string,number> = {"-1.5":0.0668,"-0.9":0.1841,"0.1":0.5398,"1.1":0.8643,"1.7":0.9554};
    near(n(p.mean),mean);
    near(n(p.variance),variance);
    near(n(p.standardDeviation),sd);
    near(n(p.correctedBoundary),correctedBoundary);
    near(z,n(p.z));
    expect(cdf[String(z)]).toBe(exact);
    expect(exact).toBe(n(p.exact));
    expect(boundary).toBeGreaterThan(0);
    expect(boundary).toBeLessThan(trials);
  },
  "maths.binomial-normal-continuity-interval": (p, exact) => {
    const trials=n(p.trials), probability=n(p.probability), mean=n(p.mean);
    const sd=n(p.standardDeviation), lower=n(p.lower), upper=n(p.upper);
    const correctedLower=lower-0.5, correctedUpper=upper+0.5;
    const lowerZ=(correctedLower-mean)/sd, upperZ=(correctedUpper-mean)/sd;
    const cdf: Record<string,number> = {"-1.7":0.0446,"-1.1":0.1357,"-0.9":0.1841,"-0.7":0.2420,"-0.5":0.3085,"0.7":0.7580,"0.9":0.8159,"1.1":0.8643,"1.3":0.9032,"1.7":0.9554};
    near(mean,trials*probability);
    near(sd,Math.sqrt(trials*probability*(1-probability)));
    near(n(p.correctedLower),correctedLower);
    near(n(p.correctedUpper),correctedUpper);
    near(lowerZ,n(p.lowerZ));
    near(upperZ,n(p.upperZ));
    expect(cdf[String(lowerZ)]).toBe(n(p.lowerArea));
    expect(cdf[String(upperZ)]).toBe(n(p.upperArea));
    near(exact,n(p.upperArea)-n(p.lowerArea));
    near(exact,n(p.exact));
    expect(lower).toBeLessThan(upper);
  },
  "maths.binomial-normal-continuity-upper-tail": (p, exact) => {
    const trials=n(p.trials), probability=n(p.probability), boundary=n(p.boundary);
    const mean=trials*probability, variance=trials*probability*(1-probability);
    const sd=Math.sqrt(variance), corrected=boundary-0.5;
    const z=(corrected-mean)/sd;
    const cdf: Record<string,number> = {"-1.7":0.0446,"-1.1":0.1357,"-0.1":0.4602,"0.9":0.8159,"1.5":0.9332};
    near(n(p.mean),mean);
    near(n(p.variance),variance);
    near(n(p.standardDeviation),sd);
    near(n(p.correctedBoundary),corrected);
    near(z,n(p.z));
    expect(cdf[String(z)]).toBe(n(p.cumulative));
    near(exact,1-n(p.cumulative));
    near(exact,n(p.exact));
    expect(boundary).toBeGreaterThan(0);
    expect(boundary).toBeLessThan(trials);
  },
  "maths.continuous-pdf-linear-probability": (p, exact) => {
    const lower=n(p.lower), upper=n(p.upper);
    const k=1/2;
    near(n(p.normalisingConstant),k);
    near(2*k,1);
    near(upper,lower+0.5);
    near(exact,(upper*upper-lower*lower)/4);
    near(exact,n(p.exact));
    expect(lower).toBeGreaterThan(0);
    expect(upper).toBeLessThan(2);
  },
  "maths.continuous-pdf-mean": (p, exact) => {
    const k=n(p.normalisingConstant);
    near(k/3,1);
    near(exact,k/4);
    near(n(p.secondMoment),k/5);
    near(exact,0.75);
    near(exact,n(p.exact));
  },
  "maths.linear-combination-independent-variance": (p, exact) => {
    const a=n(p.coefficientX), b=n(p.coefficientY);
    const varianceX=n(p.varianceX), varianceY=n(p.varianceY);
    const independentlyCalculated=a*a*varianceX+b*b*varianceY;
    near(exact,independentlyCalculated);
    near(exact,n(p.exact));
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(0);
    expect(varianceX).toBeGreaterThan(0);
    expect(varianceY).toBeGreaterThan(0);
  },
  "maths.sample-mean-standard-error": (p, exact) => {
    const sigma=n(p.populationStandardDeviation), sampleSize=n(p.sampleSize);
    const variance=sigma*sigma/sampleSize;
    near(n(p.varianceOfMean),variance);
    near(exact,Math.sqrt(variance));
    near(exact,sigma/Math.sqrt(sampleSize));
    near(exact,n(p.exact));
    expect(sampleSize).toBeGreaterThan(1);
    expect(sigma).toBeGreaterThan(0);
  },
  "maths.sample-proportion-confidence-margin": (p, exact) => {
    const sampleSize=n(p.sampleSize), proportion=n(p.sampleProportion);
    const independentlyCalculated=1.96*Math.sqrt(proportion*(1-proportion)/sampleSize);
    expect(n(p.successes)).toBe(sampleSize*proportion);
    near(n(p.standardError),Math.sqrt(proportion*(1-proportion)/sampleSize));
    near(exact,independentlyCalculated);
    near(exact,n(p.margin));
    near(exact,n(p.exact));
    expect(proportion).toBeGreaterThan(0);
    expect(proportion).toBeLessThan(1);
    expect(sampleSize).toBeGreaterThanOrEqual(400);
  },
  "maths.normal-mean-hypothesis-test-statistic": (p, exact) => {
    const mu=n(p.hypothesisedMean), sigma=n(p.populationStandardDeviation);
    const sampleSize=n(p.sampleSize), sampleMean=n(p.sampleMean);
    const standardError=sigma/Math.sqrt(sampleSize);
    near(n(p.standardError),standardError);
    near(exact,(sampleMean-mu)/standardError);
    near(exact,n(p.exact));
    expect(sampleMean).toBeGreaterThan(mu);
    expect([1.5,1.8,2.1,2.4,2.7]).toContain(exact);
  },
  "maths.binomial-normal-continuity-z": (p, exact) => {
    const trials=n(p.trials), probability=n(p.probability), boundary=n(p.boundary);
    const mean=trials*probability;
    const variance=trials*probability*(1-probability);
    const sd=Math.sqrt(variance);
    const corrected=boundary+0.5;
    near(n(p.mean),mean);
    near(n(p.variance),variance);
    near(n(p.standardDeviation),sd);
    near(n(p.correctedBoundary),corrected);
    near(exact,(corrected-mean)/sd);
    expect(exact).not.toBeCloseTo((boundary-mean)/sd,8);
  },
"maths.normal-below-threshold": (p, exact) => {
    const mean=n(p.mean), standardDeviation=n(p.standardDeviation), threshold=n(p.threshold), z=n(p.z);
    near((threshold-mean)/standardDeviation,z);
    const table: Record<number,number> = {0.5:0.6915,1:0.8413,1.5:0.9332,2:0.9772};
    expect(table[z]).toBe(exact);
    expect(exact).toBe(n(p.probability));
    expect(threshold).toBeGreaterThan(mean);
  },
  "maths.binomial-variance": (p, exact) => {
    const trials=n(p.trials), probability=n(p.probability);
    near(exact,trials*probability*(1-probability));
    expect(n(p.numerator)/5).toBe(probability);
    expect(trials).toBeGreaterThan(0);
    expect(probability).toBeGreaterThan(0);
    expect(probability).toBeLessThan(1);
  },
  "maths.poisson-exact-probability": (p, exact) => {
    const lambda=n(p.lambda), events=n(p.events);
    let factorial=1;
    for(let i=2;i<=events;i+=1) factorial*=i;
    const independentlyCalculated=Math.exp(-lambda)*lambda**events/factorial;
    near(exact,independentlyCalculated);
    expect(n(p.factorial)).toBe(factorial);
    expect(lambda).toBeGreaterThan(0);
    expect(events).toBeGreaterThanOrEqual(0);
  },
  "maths.normal-upper-tail-quantile": (p, exact) => {
    const mean=n(p.mean), standardDeviation=n(p.standardDeviation), z=n(p.z);
    near(exact,mean+z*standardDeviation);
    expect(standardDeviation).toBeGreaterThan(0);
    expect([1.282,1.645,2.326]).toContain(z);
    expect(["10%","5%","1%"]).toContain(String(p.tail));
  },
  "maths.geometric-first-success": (p, exact) => {
    const probability=n(p.probability), trial=n(p.trial);
    const independentlyCalculated=(1-probability)**(trial-1)*probability;
    near(exact,independentlyCalculated);
    expect(n(p.numerator)/5).toBe(probability);
    expect(trial).toBeGreaterThan(1);
    expect(probability).toBeGreaterThan(0);
    expect(probability).toBeLessThan(1);
  },
  "maths.binomial-exact-probability": (p, exact) => {
    const trials=n(p.trials), successes=n(p.successes), probability=n(p.probability);
    let choose=1;
    for(let i=1;i<=successes;i+=1) choose=choose*(trials-i+1)/i;
    const independentlyCalculated=choose*probability**successes*(1-probability)**(trials-successes);
    near(exact,independentlyCalculated);
    near(n(p.combinations),choose);
    expect(successes).toBeGreaterThan(0);
    expect(successes).toBeLessThan(trials);
    expect(probability).toBeGreaterThan(0);
    expect(probability).toBeLessThan(1);
  },
  "maths.integration-substitution-power": (p, exact) => {
    const power=n(p.power);
    const antiderivative=(u:number)=>u**(power+1)/(power+1);
    const evaluated=antiderivative(2)-antiderivative(1);
    near(evaluated,exact);
    expect(exact).toBe((2**(power+1)-1)/(power+1));
  },
  "maths.complex-locus-circle-maximum-modulus": (p, exact) => {
    const a=n(p.a), b=n(p.b), radius=n(p.radius);
    const distance=Math.hypot(a,b);
    near(exact,distance+radius);
    const farthest=(distance===0)?radius:distance+radius;
    near(exact,farthest);
    expect(radius).toBeGreaterThan(0);
  },
  "maths.partial-fractions-log-integral": (p, exact) => {
    const a=n(p.a), b=n(p.b), xCoefficient=n(p.xCoefficient), constant=n(p.constant);
    expect(a+b).toBe(xCoefficient);
    expect(2*a+b).toBe(constant);
    const decomposed=(x:number)=>a/(x+1)+b/(x+2);
    const original=(x:number)=>(xCoefficient*x+constant)/((x+1)*(x+2));
    for (const x of [0,0.25,0.5,0.75,1]) near(decomposed(x),original(x));
    near(exact,a*Math.log(2)+b*Math.log(1.5));
  },
  "maths.integration-by-parts-x-cos": (p, exact) => {
    const k=n(p.k), upper=n(p.upper);
    const antiderivative=(x:number)=>x*Math.sin(k*x)/k+Math.cos(k*x)/(k*k);
    const evaluated=antiderivative(upper)-antiderivative(0);
    near(evaluated,exact);
    near(upper,Math.PI/(2*k));
    near(exact,Math.PI/(2*k*k)-1/(k*k));
  },
  "maths.complex-square-root-cartesian": (p, exact) => {
    const a=n(p.u), b=n(p.v), real=n(p.real), imaginary=n(p.imaginary);
    expect(a*a-b*b).toBe(real);
    expect(2*a*b).toBe(imaginary);
    near(Math.hypot(real,imaginary), n(p.modulus));
    expect(exact).toBe(a);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(0);
  },
  "maths.complex-conjugate-root-factor": (p, exact) => {
    const real=n(p.real), imaginary=n(p.imaginary);
    const productReal=real*real-imaginary*(-imaginary);
    const productImaginary=real*(-imaginary)+imaginary*real;
    expect(productReal).toBe(real*real+imaginary*imaginary);
    expect(productImaginary).toBe(0);
    expect(exact).toBe(n(p.constant));
    expect(exact).toBeGreaterThan(0);
    expect(n(p.linear)).toBe(-2*real);
  },
  "maths.complex-polar-product-modulus": (p, exact) => {
    const r1=n(p.r1), r2=n(p.r2);
    expect(r1).toBeGreaterThan(0);
    expect(r2).toBeGreaterThan(0);
    expect(exact).toBe(r1*r2);
    expect(exact).toBe(n(p.exact));
  },
  "maths.complex-polar-quotient-argument": (p, exact) => {
    const raw=n(p.theta1)-n(p.theta2);
    const principal=((raw+180)%360+360)%360-180;
    const expected=principal===-180?180:principal;
    expect(raw).toBe(n(p.raw));
    expect(exact).toBe(expected);
    expect(exact).toBe(n(p.exact));
    expect(exact).toBeGreaterThan(-180);
    expect(exact).toBeLessThanOrEqual(180);
  },
  "maths.differential-equation-power": (p, exact) => {
    const power=n(p.power), coefficient=n(p.coefficient), constant=n(p.constant), x=n(p.x);
    const integratedCoefficient=n(p.integratedCoefficient);
    near(coefficient/(power+1), integratedCoefficient);
    near(integratedCoefficient*x**(power+1)+constant, exact);
    expect(exact).toBe(n(p.exact));
  },
  "maths.discrete-frequency-mean": (p, exact) => {
      const values = String(p.values).split(",").map(Number);
      const frequencies = String(p.frequencies).split(",").map(Number);
      expect(values).toHaveLength(4); expect(frequencies).toHaveLength(4);
      const total = frequencies.reduce((a,b)=>a+b,0);
      const weighted = values.reduce((sum,value,i)=>sum+value*frequencies[i],0);
      near(n(p.totalFrequency),total); near(n(p.weightedTotal),weighted); near(exact,weighted/total);
    },
    "maths.sample-standard-deviation": (p, exact) => { const data=String(p.data).split(",").map(Number); const mean=data.reduce((s,v)=>s+v,0)/data.length; const sum=data.reduce((s,v)=>s+(v-mean)**2,0); near(Math.sqrt(sum/(data.length-1)),exact); near(n(p.mean),mean); near(n(p.sumSquares),sum); expect(data.length).toBe(5); },
    "maths.variance": (p, exact) => {
    const data=String(p.data).split(",").map(Number);
    const mean=data.reduce((s,v)=>s+v,0)/data.length;
    near(data.reduce((s,v)=>s+(v-mean)**2,0)/data.length,exact);
    near(n(p.mean),mean);
  },
"maths.mean": (p, exact) => {
    const data = String(p.data).split(",").map(Number);
    near(data.reduce((s, v) => s + v, 0) / data.length, exact);
  },
  "maths.binomial-coefficient": (p, exact) => expect(exact).toBe(factorial(n(p.n)) / (factorial(n(p.r)) * factorial(n(p.n) - n(p.r)))),
  "maths.gradient": (p, exact) => expect((n(p.y1) + n(p.m) * n(p.dx) - n(p.y1)) / ((n(p.x1) + n(p.dx)) - n(p.x1))).toBe(exact),
  "physics.hookes-law-spring-constant": (p, exact) => {
    const force = n(p.force), extension = n(p.extension);
    expect(force).toBeGreaterThan(0);
    expect(extension).toBeGreaterThan(0);
    expect(exact).toBe(n(p.springConstant));
    near(force / extension, exact);
  },
  "physics.impulse-trapezoidal-force-time-graph": (p, exact) => {
    const f1=n(p.initialForce), f2=n(p.finalForce), t=n(p.duration);
    expect(f1).toBeGreaterThan(0);
    expect(f2).toBeGreaterThan(0);
    expect(t).toBeGreaterThan(0);
    // Trapezoid decomposed into a rectangle and triangle.
    near(f1*t + 0.5*(f2-f1)*t, exact);
    near((f1+f2)*t/2, exact);
  },
  "physics.impulse-triangular-force-time-graph": (p, exact) => {
    const peak = n(p.peakForce), duration = n(p.duration);
    expect(peak).toBeGreaterThan(0);
    expect(duration).toBeGreaterThan(0);
    // Integrate the linear rise and fall: each half is a triangle.
    const risingArea = 0.5 * (duration / 2) * peak;
    const fallingArea = 0.5 * (duration / 2) * peak;
    near(risingArea + fallingArea, exact);
    near(0.5 * peak * duration, exact);
  },
  "physics.impulse-change-in-momentum": (p, exact) => {
    const mass = n(p.mass), initial = n(p.initialSpeed), final = n(p.finalSpeed);
    expect(mass).toBeGreaterThan(0);
    expect(initial).toBeGreaterThan(0);
    expect(final).toBeGreaterThan(0);
    // Rebound reverses velocity, so Δp = m(−v − u); impulse magnitude is m(u + v).
    expect(exact).toBe(mass * (initial + final));
    expect(Math.abs(mass * (-final - initial))).toBe(exact);
  },
    "physics.final-velocity-from-impulse": (p, exact) => {
    const mass=n(p.mass), initial=n(p.initial), impulse=n(p.impulse);
    expect(mass).toBeGreaterThan(0); expect(impulse).toBeGreaterThan(0);
    near(mass*(exact-initial),impulse);
    near(initial+impulse/mass,exact);
  },
"physics.impulse-from-force-time": (p, exact) => {
    expect(n(p.force)).toBeGreaterThan(0);
    expect(n(p.time)).toBeGreaterThan(0);
    expect(exact).toBe(n(p.force) * n(p.time));
  },
  "physics.density": (p, exact) => near(n(p.mass) / n(p.volume), exact),
  "physics.practical-repeat-readings": (p, exact) => {
    const readings = String(p.readings).split(",").map(Number);
    expect(readings.length).toBe(4);
    const range = Math.max(...readings) - Math.min(...readings);
    expect(range).toBe(n(p.spread));
    expect(exact).toBe(range / 2);
  },
  "physics.practical-percentage-uncertainty": (p, exact) => {
    expect(n(p.measured)).toBeGreaterThan(0);
    expect(n(p.absoluteUncertainty)).toBeGreaterThan(0);
    near((n(p.absoluteUncertainty) / n(p.measured)) * 100, exact);
  },
  "physics.practical-graph-intercept": (p, exact) => {
    const x1 = n(p.x1), x2 = n(p.x2), y1 = n(p.y1), y2 = n(p.y2);
    const gradient = (y2 - y1) / (x2 - x1);
    expect(gradient).toBe(n(p.gradient));
    expect(y1 - gradient * x1).toBe(exact);
    expect(y2 - gradient * x2).toBe(exact);
    expect(exact).toBe(n(p.intercept));
  },
  "physics.practical-graph-gradient": (p, exact) => {
    expect(n(p.x2) - n(p.x1)).toBe(n(p.dx));
    expect(n(p.y2) - n(p.y1)).toBe(n(p.gradient) * n(p.dx));
    expect(exact).toBe(n(p.gradient));
  },
  "physics.acceleration-from-data": (p, exact) => {
    const elapsed = n(p.t2) - n(p.t1);
    expect(elapsed).toBeGreaterThan(0);
    near((n(p.v2) - n(p.v1)) / elapsed, exact);
    expect(exact).toBe(n(p.a));
  },
  "physics.power-from-force-velocity": (p, exact) => {
    const force = n(p.force), velocity = n(p.velocity);
    expect(force).toBeGreaterThan(0);
    expect(velocity).toBeGreaterThan(0);
    expect(exact).toBe(force * velocity);
  },
  "physics.useful-power-efficiency": (p, exact) => {
    const inputPower = n(p.inputPower), efficiency = n(p.efficiency);
    expect(inputPower).toBeGreaterThan(0);
    expect(efficiency).toBeGreaterThan(0);
    expect(efficiency).toBeLessThanOrEqual(100);
    expect(exact).toBe(inputPower * efficiency / 100);
    expect(exact).toBe(n(p.usefulPower));
  },
  "physics.efficiency-energy": (p, exact) => {
    const input = n(p.input), useful = n(p.useful);
    expect(input).toBeGreaterThan(0);
    expect(useful).toBeGreaterThan(0);
    expect(useful).toBeLessThanOrEqual(input);
    near((useful / input) * 100, exact);
    expect(exact).toBe(n(p.efficiency));
  },
  "physics.energy-conservation": (p, exact) => {
    const input = n(p.input), useful = n(p.useful), dissipated = n(p.dissipated);
    expect(input).toBeGreaterThan(0);
    expect(useful).toBeGreaterThan(0);
    expect(useful).toBeLessThan(input);
    expect(dissipated).toBeGreaterThan(0);
    expect(useful + dissipated).toBe(input);
    expect(exact).toBe(dissipated);
  },
  "physics.elastic-potential-energy": (p, exact) => {
    const k = n(p.stiffness), extension = n(p.extension);
    expect(k).toBeGreaterThan(0);
    expect(extension).toBeGreaterThan(0);
    expect(0.5 * k * extension * extension).toBeCloseTo(exact, 12);
    expect(exact).toBe(n(p.answer));
  },
  "physics.work-done": (p, exact) => {
    const force = n(p.force), displacement = n(p.distance);
    expect(force).toBeGreaterThan(0);
    expect(displacement).toBeGreaterThan(0);
    expect(force * displacement).toBe(exact);
    expect(exact).toBe(n(p.force) * n(p.distance));
  },
  "physics.suvat-v": (p, exact) => expect(exact).toBe(n(p.u) + n(p.a) * n(p.t)),
  "physics.suvat-s": (p, exact) => near(((n(p.u) + (n(p.u) + n(p.a) * n(p.t))) / 2) * n(p.t), exact),
  "physics.newton-second": (p, exact) => near(exact * n(p.m) + n(p.f), n(p.applied)),
  "physics.kinetic-energy": (p, exact) => near((n(p.m) * n(p.v) * n(p.v)) / 2, exact),
  "physics.gravitational-pe": (p, exact) => near(n(p.m) * n(p.h) * 9.81, exact),
  "physics.power": (p, exact) => near(exact * n(p.t), n(p.work)),
  "physics.momentum-collision": (p, exact) => near((n(p.m1) + n(p.m2)) * exact, n(p.m1) * n(p.u1)),
  "physics.momentum-two-stage-collisions": (p, exact) => {
    const m1=n(p.m1), m2=n(p.m2), m3=n(p.m3), u=n(p.initialSpeed);
    const firstCombinedMass=m1+m2, totalMass=firstCombinedMass+m3;
    const firstVelocity=(m1*u)/firstCombinedMass;
    const secondVelocity=(firstCombinedMass*firstVelocity)/totalMass;
    expect(firstCombinedMass).toBe(n(p.combinedMass));
    expect(totalMass).toBe(n(p.totalMass));
    near(firstVelocity,n(p.firstSpeed));
    near(secondVelocity,exact);
    // Total momentum before and after both perfectly inelastic collisions.
    near(totalMass*exact,m1*u);
  },
  "physics.momentum-opposite-directions": (p, exact) => {
    const m1 = n(p.m1), m2 = n(p.m2), u1 = n(p.u1), u2 = n(p.u2);
    expect(m1).toBeGreaterThan(0);
    expect(m2).toBeGreaterThan(0);
    expect(u1).toBeGreaterThan(0);
    expect(u2).toBeGreaterThan(0);
    near((m1 + m2) * exact, m1 * u1 - m2 * u2);
    expect(p.direction).toBe(exact > 0 ? "to the right" : exact < 0 ? "to the left" : "at rest");
  },
  "physics.parallel-resistors": (p, exact) => near(1 / exact, 1 / n(p.r1) + 1 / n(p.r2)),
  "physics.charge-current-time": (p, exact) => {
    const current = n(p.current);
    const time = n(p.time);
    expect(current).toBeGreaterThanOrEqual(2);
    expect(time).toBeGreaterThanOrEqual(5);
    expect(exact).toBe(current * time);
    expect(exact).toBe(n(p.charge));
  },
  "physics.microscopic-current": (p, exact) => {
    const density = n(p.numberDensityCoefficient) * 1e28;
    const area = n(p.areaMm2) * 1e-6;
    const driftSpeed = n(p.driftSpeedMmS) * 1e-3;
    const expected = density * area * driftSpeed * 1.6e-19;
    expect(n(p.numberDensityCoefficient)).toBeGreaterThanOrEqual(2);
    expect(n(p.areaMm2)).toBeGreaterThan(0);
    expect(n(p.driftSpeedMmS)).toBeGreaterThan(0);
    near(exact, expected, 1e-10);
    near(exact, n(p.exact), 1e-10);
  },
  "physics.ohms-law": (p, exact) => near(exact * n(p.r), n(p.v)),
  "physics.wave-speed": (p, exact) => near(exact / n(p.f), n(p.lambda), 1e-9),
  "physics.pressure": (p, exact) => near(exact * n(p.a), n(p.f)),
  "physics.half-life": (p, exact) => {
    expect(exact * 2 ** n(p.halfLives)).toBe(n(p.start));
    expect(Number.isInteger(exact)).toBe(true);
  },
  "chemistry.atom-economy": (p, exact) => {
    expect(n(p.totalMr)).toBeGreaterThan(n(p.desiredMr));
    near((n(p.desiredMr) / n(p.totalMr)) * 100, exact);
  },
  "chemistry.percentage-composition": (p, exact) => {
    near((n(p.elementMass) / formulaMass(String(p.formula))) * 100, exact);
    expect(n(p.count)).toBeGreaterThanOrEqual(1);
  },
  "chemistry.relative-formula-mass": (p, exact) => near(exact, formulaMass(String(p.formula))),
  "chemistry.moles-from-mass": (p, exact) => near(exact * formulaMass(String(p.formula)), n(p.mass)),
  "chemistry.mass-from-moles": (p, exact) => near(exact / n(p.n), formulaMass(String(p.formula))),
  "chemistry.concentration": (p, exact) => near(exact * (n(p.volume) / 1000), n(p.n)),
  "chemistry.gas-volume": (p, exact) => near(exact / 24, n(p.n)),
  "chemistry.ph-strong-acid": (p, exact) => near(10 ** -exact, n(p.c), 1e-9),
  "chemistry.percentage-yield": (p, exact) => {
    near((exact / 100) * n(p.theoretical), n(p.actual));
    expect(exact).toBeLessThan(100);
  },
  "chemistry.dilution": (p, exact) => near(0 + exact * n(p.c2), n(p.c1) * n(p.v1)),
  "cs.twos-complement": (p, exact) => {
    const bits = String(p.bits);
    expect(bits).toMatch(/^[01]{8}$/);
    expect(bits[0]).toBe("1");
    expect(parseInt(bits, 2) - 256).toBe(exact);
    expect(exact).toBe(-n(p.magnitude));
  },
  "cs.binary-addition": (p, exact) => {
    expect(n(p.a)).toBeGreaterThan(0);
    expect(n(p.b)).toBeGreaterThan(0);
    expect(n(p.a) + n(p.b)).toBe(n(p.sum));
    expect(exact).toBe(n(p.sum));
  },
  "cs.binary-to-denary": (p, exact) => expect(exact).toBe(parseInt(String(p.bits), 2)),
  "cs.hex-to-denary": (p, exact) => expect(exact).toBe(parseInt(String(p.hex), 16)),
  "cs.image-file-size": (p, exact) => expect(exact * 8).toBe(n(p.w) * n(p.h) * n(p.depth)),
  "cs.sound-file-size": (p, exact) => expect(exact * 8).toBe(n(p.rate) * n(p.seconds) * n(p.depth)),
  "cs.pseudocode-assignment-trace": (p, exact) => {
    expect(n(p.x)).toBe(n(p.a) * n(p.b) + n(p.c));
    expect(exact).toBe(n(p.x) - n(p.a));
    expect(exact).toBe(n(p.result));
  },
  "cs.pseudocode-loop-accumulator": (p, exact) => {
    let total = 0;
    for (let counter = 1; counter <= n(p.n); counter++) total += counter * n(p.step);
    expect(exact).toBe(total);
    expect(exact).toBe(n(p.result));
  },
  "cs.pseudocode-nested-loops": (p, exact) => {
    let total = 0;
    for (let outer = 1; outer <= n(p.outerLimit); outer++) {
      for (let inner = 1; inner <= outer; inner++) total += outer * inner * n(p.multiplier);
    }
    expect(exact).toBe(total);
    expect(exact).toBe(n(p.result));
  },
  "cs.procedure-parameter-return": (p, exact) => {
    const local = n(p.input) * n(p.multiplier);
    expect(local).toBe(n(p.local));
    expect(local + n(p.offset)).toBe(exact);
    expect(exact).toBe(n(p.result));
  },
  "cs.local-global-variable-trace": (p, exact) => {
    const local = n(p.argument) * 2 + n(p.increment);
    expect(local).toBe(n(p.localResult));
    expect(exact).toBe(n(p.globalStart));
    expect(exact).toBe(n(p.result));
  },
  "cs.procedure-array-mutation-return": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    const position = n(p.position), amount = n(p.amount);
    expect(values).toHaveLength(4);
    expect(position).toBeGreaterThanOrEqual(1);
    expect(position).toBeLessThanOrEqual(4);
    expect(n(p.updatedValue)).toBe(values[position - 1] + amount);
    values[position - 1] += amount;
    const returned = values.reduce((sum, value) => sum + value, 0);
    expect(n(p.originalTotal)).toBe(returned - amount);
    expect(exact).toBe(returned);
    expect(exact).toBe(n(p.result));
  },
  "cs.array-parameter-subroutine": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    const first = values[n(p.firstIndex) - 1];
    const second = values[n(p.secondIndex) - 1];
    expect(first).toBe(n(p.first));
    expect(second).toBe(n(p.second));
    expect(first * 2 + second).toBe(exact);
    expect(exact).toBe(n(p.result));
  },
  "cs.selection-counter-trace": (p, exact) => {
    const scores = String(p.scores).split(",").map(Number);
    const passMark = n(p.passMark);
    const independentlyCounted = scores.filter(score => score >= passMark).length;
    expect(scores).toHaveLength(5);
    expect(scores.every(score => Number.isFinite(score))).toBe(true);
    expect(independentlyCounted).toBe(3);
    expect(exact).toBe(independentlyCounted);
    expect(exact).toBe(n(p.passed));
  },
  "cs.while-loop-trace": (p, exact) => {
    const start = n(p.start), increment = n(p.increment), limit = n(p.limit);
    let value = start, iterations = 0;
    while (value < limit) { value += increment; iterations++; }
    expect(start).toBeLessThan(limit);
    expect(increment).toBeGreaterThan(0);
    expect(value).toBeGreaterThanOrEqual(limit);
    expect(value - increment).toBeLessThan(limit);
    expect(n(p.finalValue)).toBe(value);
    expect(n(p.iterations)).toBe(iterations);
    expect(exact).toBe(iterations);
  },
  "cs.repeat-until-trace": (p, exact) => {
    let value = n(p.start);
    let iterations = 0;
    do { value += n(p.increment); iterations++; } while (value < n(p.limit));
    expect(value).toBe(n(p.finalValue));
    expect(iterations).toBe(exact);
    expect(exact).toBe(n(p.iterations));
  },
  "cs.array-element-update": (p, exact) => {
    expect(exact).toBe(n(p.first) + n(p.second));
    expect(exact).toBe(n(p.result));
  },
  "cs.boolean-expression-evaluation": (p, exact) => {
    const expected = (n(p.a) === 1 && n(p.b) === 0) || n(p.c) === 1 ? 1 : 0;
    expect(exact).toBe(expected);
    expect(n(p.result)).toBe(expected);
  },

  "cs.cpu-fetch-decode-execute-trace": (p,e) => {
    const first=n(p.first), second=n(p.second);
    const firstAddress=n(p.firstAddress), secondAddress=n(p.secondAddress);
    const initialPC=n(p.initialPC);
    const pcAfterFirstFetch=initialPC+1;
    const pcAfterSecondFetch=pcAfterFirstFetch+1;
    const accumulatorAfterLoad=first;
    const accumulatorAfterAdd=accumulatorAfterLoad+second;
    expect(firstAddress).toBe(300);
    expect(secondAddress).toBe(301);
    expect(pcAfterFirstFetch).toBe(101);
    expect(pcAfterSecondFetch).toBe(n(p.finalPC));
    expect(accumulatorAfterLoad).toBe(n(p.accumulatorAfterLoad));
    expect(accumulatorAfterAdd).toBe(e);
    expect(e).toBe(n(p.expected));
  },
  "cs.memory-addressable-capacity": (p,e) => {
    const addressBits=n(p.addressBits), wordBits=n(p.wordBits);
    const locations=2 ** addressBits;
    const bytesPerLocation=wordBits/8;
    const capacityKiB=locations*bytesPerLocation/1024;
    expect(locations).toBe(n(p.locations));
    expect(bytesPerLocation).toBe(n(p.bytesPerLocation));
    expect(capacityKiB).toBe(n(p.capacityKiB));
    expect(e).toBe(capacityKiB);
    expect(Number.isInteger(e)).toBe(true);
  },
  "cs.logic-gates-combined-output": (p,e) => {
    const a=n(p.a), b=n(p.b), c=n(p.c);
    const independentlyCalculated=(a & (1-b)) | (b ^ c);
    expect(n(p.notB)).toBe(1-b);
    expect(n(p.andTerm)).toBe(a & (1-b));
    expect(n(p.xorTerm)).toBe(b ^ c);
    expect(e).toBe(independentlyCalculated);
    expect(e).toBe(n(p.expected));
    expect([0,1]).toContain(e);
  },
  "cs.combined-array-stack-queue-trace": (p,e) => {
    const array=String(p.array).split(",").map(Number);
    const total=array.reduce((sum,value)=>sum+value,0);
    const stack=[n(p.stackStart)]; stack.push(n(p.pushed));
    const popped=stack.pop()!;
    const queue=[n(p.queueStart)]; queue.push(n(p.enqueued));
    const dequeued=queue.shift()!;
    expect(popped).toBe(n(p.popped)); expect(dequeued).toBe(n(p.dequeued));
    expect(total).toBe(n(p.arrayTotal));
    expect(total+popped+dequeued).toBe(e);
    expect(e).toBe(n(p.expected));
  },
  "cs.linked-list-insert-node": (p,e) => {
    const values=String(p.values).split(",").map(Number);
    const inserted=n(p.inserted);
    const updated=[values[0],values[1],inserted,...values.slice(2)];
    expect(updated[2]).toBe(e); expect(e).toBe(inserted);
    expect(n(p.successor)).toBe(values[2]); expect(e).toBe(n(p.expected));
  },
  "cs.linked-list-delete-node": (p,e) => {
    const values=String(p.values).split(",").map(Number); const updated=[values[0],...values.slice(2)];
    expect(updated[1]).toBe(e); expect(e).toBe(n(p.expected)); expect(n(p.deleted)).toBe(values[1]);
  },
  "cs.linked-list-traversal": (p,e) => {
    const values=String(p.values).split(",").map(Number);
    expect(values.length).toBe(4); expect(e).toBe(values[1]); expect(e).toBe(n(p.target)); expect(n(p.visitedIndex)).toBe(2);
  },
  "cs.circular-queue-wraparound": (p,e) => {
    const capacity=n(p.capacity); const buffer=String(p.initial).split(","); let head=3; let tail=1; let count=3;
    for(const op of String(p.operations).split(",")){ if(op.startsWith("ENQUEUE:")){ expect(count).toBeLessThan(capacity); buffer[tail]=op.slice(8); tail=(tail+1)%capacity; count++; } else { expect(count).toBeGreaterThan(0); buffer[head]=""; head=(head+1)%capacity; count--; } }
    expect(head).toBe(e); expect(head).toBe(n(p.finalHead));
  },
  "cs.queue-operation-trace": (p,e) => {
    const queue=String(p.initial).split(",").map(Number);
    for (const operation of String(p.operations).split(",")) {
      if (operation.startsWith("ENQUEUE:")) queue.push(Number(operation.slice(8)));
      else if (operation==="DEQUEUE") { expect(queue.length).toBeGreaterThan(0); queue.shift(); }
    }
    expect(queue.length).toBe(e); expect(queue.length).toBe(n(p.finalSize));
  },
  "cs.stack-operation-trace": (p,e) => {
    const initial=String(p.initial).split(",").filter(Boolean).map(Number);
    const stack=[...initial];
    for (const operation of String(p.operations).split(",")) {
      if (operation.startsWith("PUSH:")) stack.push(Number(operation.slice(5)));
      else if (operation==="POP") { expect(stack.length).toBeGreaterThan(0); stack.pop(); }
    }
    expect(stack.length).toBe(e); expect(stack.length).toBe(n(p.finalSize));
  },
  "cs.bubble-sort-comparisons": (p,e) => { const length=String(p.values).split(",").length; expect(length).toBe(n(p.length)); expect(e).toBe(length*(length-1)/2); const values=String(p.values).split(",").map(Number); const inversions=values.reduce((count,value,index)=>count+values.slice(index+1).filter(next=>value>next).length,0); expect(n(p.swaps)).toBe(inversions); expect(e).toBe(length*(length-1)/2); },
  "cs.bubble-sort-first-pass": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    let swaps = 0;
    for (let i = 0; i < values.length - 1; i++) {
      if (values[i] > values[i + 1]) {
        const temporary = values[i];
        values[i] = values[i + 1];
        values[i + 1] = temporary;
        swaps++;
      }
    }
    expect(values.length).toBe(n(p.length));
    expect(swaps).toBe(n(p.swaps));
    expect(exact).toBe(swaps);
    expect(n(p.comparisons)).toBe(values.length - 1);
  },

  "cs.insertion-sort-shifts": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    let shifts = 0;
    let comparisons = 0;
    for (let index = 1; index < values.length; index++) {
      const key = values[index];
      let position = index - 1;
      while (position >= 0) {
        comparisons++;
        if (values[position] <= key) break;
        values[position + 1] = values[position];
        position--;
        shifts++;
      }
      values[position + 1] = key;
    }
    expect(values.length).toBe(n(p.length));
    expect(values.every((value, index) => index === 0 || values[index - 1] <= value)).toBe(true);
    expect(shifts).toBe(n(p.shifts));
    expect(comparisons).toBe(n(p.comparisons));
    expect(exact).toBe(shifts);
  },
  "cs.recursive-factorial-trace": (p, exact) => {
    const value = n(p.value);
    let result = 1;
    for (let i = 2; i <= value; i++) result *= i;
    expect(value).toBeGreaterThanOrEqual(3);
    expect(value).toBeLessThanOrEqual(7);
    expect(exact).toBe(result);
    expect(exact).toBe(n(p.result));
  },
  "cs.merge-sort-comparisons": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    let count = 0;
    const sort = (a: number[]): number[] => {
      if (a.length < 2) return a;
      const mid = Math.floor(a.length / 2);
      const left = sort(a.slice(0, mid)), right = sort(a.slice(mid));
      const out: number[] = [];
      let i = 0, j = 0;
      while (i < left.length && j < right.length) {
        count++;
        if (left[i] < right[j]) out.push(left[i++]); else out.push(right[j++]);
      }
      return out.concat(left.slice(i), right.slice(j));
    };
    expect(sort(values)).toEqual([...values].sort((a, b) => a - b));
    expect(count).toBe(n(p.comparisons));
    expect(exact).toBe(count);
  },
  "cs.selection-sort-comparisons": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    const working = [...values];
    let comparisons = 0;
    let swaps = 0;
    for (let start = 0; start < working.length - 1; start++) {
      let minimum = start;
      for (let index = start + 1; index < working.length; index++) {
        comparisons++;
        if (working[index] < working[minimum]) minimum = index;
      }
      if (minimum !== start) {
        const temporary = working[start];
        working[start] = working[minimum];
        working[minimum] = temporary;
        swaps++;
      }
    }
    expect(working).toEqual([...values].sort((a, b) => a - b));
    expect(comparisons).toBe((values.length * (values.length - 1)) / 2);
    expect(comparisons).toBe(n(p.comparisons));
    expect(swaps).toBe(n(p.swaps));
    expect(exact).toBe(comparisons);
  },
  "cs.binary-search-comparisons": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    const target = n(p.target);
    let low = 0, high = values.length - 1, comparisons = 0, found = false;
    while (low <= high) {
      comparisons++;
      const middle = Math.floor((low + high) / 2);
      if (values[middle] === target) { found = true; break; }
      if (values[middle] < target) low = middle + 1;
      else high = middle - 1;
    }
    expect(values.length).toBe(n(p.length));
    expect(values.every((value, index) => index === 0 || values[index - 1] < value)).toBe(true);
    expect(found).toBe(true);
    expect(values[n(p.targetIndex)]).toBe(target);
    expect(exact).toBe(comparisons);
    expect(n(p.comparisons)).toBe(comparisons);
  },
  "cs.linear-search-comparisons": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    const target = n(p.target);
    const index = values.indexOf(target);
    const comparisons = index < 0 ? values.length : index + 1;
    expect(values.length).toBe(n(p.length));
    expect(exact).toBe(comparisons);
    expect(n(p.result)).toBe(comparisons);
    expect(index >= 0 ? 1 : 0).toBe(n(p.found));
  },
    "cs.array-traversal-accumulator": (p, exact) => {
    const values = String(p.values).split(",").map(Number);
    let total = 0;
    for (let index = 0; index < values.length; index++) total += values[index];
    expect(values.length).toBe(n(p.length));
    expect(total).toBe(n(p.total));
    expect(exact).toBe(total);
  },
    "physics.centripetal-force": (p, exact) => {
      const independentlyCalculated = n(p.mass) * n(p.speed) ** 2 / n(p.radius);
      expect(n(p.mass)).toBeGreaterThan(0);
      expect(n(p.speed)).toBeGreaterThan(0);
      expect(n(p.radius)).toBeGreaterThan(0);
      expect(independentlyCalculated).toBe(n(p.force));
      expect(exact).toBe(independentlyCalculated);
    },
    "physics.specific-latent-heat-energy": (p, exact) => {
    const mass = n(p.mass);
    const latentHeat = n(p.specificLatentHeat);
    expect(["fusion", "vaporisation"]).toContain(p.phase);
    expect(latentHeat).toBe(p.phase === "fusion" ? 3.34e5 : 2.26e6);
    expect(exact).toBe(mass * latentHeat);
    expect(exact).toBe(n(p.energy));
    expect(mass).toBeGreaterThan(0);
  },
  "physics.specific-heat-capacity-energy": (p, exact) => {
      const independentlyCalculated = n(p.mass) * n(p.specificHeatCapacity) * n(p.temperatureChange);
      expect(n(p.mass)).toBeGreaterThan(0);
      expect(n(p.specificHeatCapacity)).toBeGreaterThan(0);
      expect(n(p.temperatureChange)).toBeGreaterThan(0);
      expect(exact).toBe(independentlyCalculated);
      expect(exact).toBe(n(p.energy));
    },
    "physics.vector-resolution-horizontal": (p, exact) => {
      const independentlyCalculated = n(p.force) * Math.cos(n(p.angle) * Math.PI / 180);
      expect([30, 45, 60]).toContain(n(p.angle));
      near(exact, independentlyCalculated, 0.000001);
      near(exact, n(p.horizontal), 0.000001);
    },
    "physics.equilibrium-moments-beam": (p, exact) => {
      const clockwiseMoment = n(p.knownForce) * n(p.knownDistanceCm);
      const independentlyBalancedForce = clockwiseMoment / n(p.unknownDistanceCm);
      expect(n(p.knownDistanceCm)).not.toBe(n(p.unknownDistanceCm));
      expect(clockwiseMoment).toBeGreaterThan(0);
      expect(exact).toBe(independentlyBalancedForce);
      expect(exact).toBe(n(p.unknownForce));
    },
    "physics.moment-of-force": (p, exact) => {
      const distance = n(p.distanceCm) / 100;
      const independentlyCalculatedMoment = n(p.force) * distance;
      expect(distance).toBe(n(p.distance));
      expect(independentlyCalculatedMoment).toBe(n(p.moment));
      expect(exact).toBe(independentlyCalculatedMoment);
    },
    "physics.acceleration-from-velocity-time": (p, exact) => {
    const calculated = (n(p.final) - n(p.initial)) / n(p.time);
    expect(n(p.final)).toBeGreaterThan(n(p.initial));
    expect(n(p.time)).toBeGreaterThan(0);
    expect(calculated).toBe(n(p.acceleration));
    expect(exact).toBe(calculated);
  },
  // Form 1-4 Mathematics
  "maths.jr.percentage-of": (p, exact) => near((n(p.amount) / 100) * n(p.pct), exact),
  "maths.jr.percentage-change": (p, exact) => near((Math.abs(n(p.newValue) - n(p.oldValue)) / n(p.oldValue)) * 100, exact, 1e-9),
  "maths.jr.simple-interest": (p, exact) => near((n(p.principal) * n(p.rate) * n(p.years)) / 100, exact),
  "maths.jr.ratio-share": (p, exact) => {
    const parts = n(p.a) + n(p.b);
    expect(n(p.total) % parts).toBe(0);
    expect(n(p.a)).not.toBe(n(p.b));
    near((n(p.total) / parts) * Math.max(n(p.a), n(p.b)), exact);
  },
  "maths.jr.direct-proportion": (p, exact) => near((n(p.unitCents) * n(p.n2)) / 100, exact),
  "maths.jr.linear-equation": (p, exact) => {
    expect(n(p.a) * exact + n(p.b)).toBe(n(p.c) * exact + n(p.d));
    expect(n(p.a)).toBeGreaterThan(n(p.c));
  },
  "maths.jr.substitution": (p, exact) => expect(n(p.a) * n(p.x) ** 2 + n(p.b) * n(p.y)).toBe(exact),
  "maths.jr.indices": (p, exact) =>
    p.kind === "indices"
      ? near((n(p.base) ** n(p.p) * n(p.base) ** n(p.q)) / n(p.base) ** n(p.r), exact)
      : near(Number(`${n(p.mantissaTenths) / 10}e${n(p.exponent)}`), exact),
  "maths.jr.pythagoras": (p, exact) => {
    expect(n(p.a) ** 2 + n(p.b) ** 2).toBe(n(p.c) ** 2);
    expect(exact).toBe(n(p.findHypotenuse) === 1 ? n(p.c) : n(p.b));
  },
  "maths.jr.area-perimeter": (p, exact) => {
    const a = n(p.a), b = n(p.b);
    if (p.kind === "rectangle") expect(exact).toBe(a * b);
    else if (p.kind === "triangle") near(0.5 * a * b, exact);
    else if (p.kind === "circle-area") near((22 / 7) * a * a, exact);
    else near(2 * (22 / 7) * a, exact);
  },
  "maths.jr.angles": (p, exact) => {
    if (p.kind === "sum") expect(exact).toBe((n(p.a) - 2) * 180);
    else if (p.kind === "regular") {
      expect(360 % n(p.a)).toBe(0);
      expect(exact).toBe(180 - 360 / n(p.a));
    } else expect(exact).toBe(180 - n(p.a) - n(p.b));
    expect(exact).toBeGreaterThan(0);
  },
  "maths.jr.speed-distance-time": (p, exact) => {
    expect(Number.isInteger(n(p.distance))).toBe(true);
    near(n(p.speed) * n(p.time), n(p.distance));
    near(p.kind === "speed" ? n(p.distance) / n(p.time) : p.kind === "time" ? n(p.distance) / n(p.speed) : n(p.speed) * n(p.time), exact);
  },
  "maths.jr.hcf-lcm": (p, exact) => {
    const a = n(p.a), b = n(p.b);
    let g = 1;
    for (let d = Math.min(a, b); d >= 1; d--) if (a % d === 0 && b % d === 0) { g = d; break; }
    expect(exact).toBe(n(p.askHcf) === 1 ? g : (a * b) / g);
  },
  "maths.jr.probability": (p, exact) => {
    expect(n(p.blue)).toBeGreaterThan(0);
    expect(n(p.green)).toBeGreaterThan(0);
    expect(Math.abs(n(p.red) / (n(p.red) + n(p.blue) + n(p.green)) - exact)).toBeLessThan(0.0006);
  },
  "maths.jr.nth-term": (p, exact) => {
    let term = n(p.first);
    for (let i = 1; i < n(p.n); i++) term += n(p.diff);
    expect(term).toBe(exact);
  },
  "maths.jr.fractions": (p, exact) => {
    if (p.kind === "of") expect((n(p.a) / n(p.q)) * n(p.p)).toBe(exact);
    else expect(Math.abs(n(p.p) / n(p.q) + n(p.r) / n(p.s) - exact)).toBeLessThan(0.0006);
  },
  "maths.jr.volume": (p, exact) => (p.kind === "cuboid" ? expect(n(p.a) * n(p.b) * n(p.c)).toBe(exact) : near((22 / 7) * n(p.a) ** 2 * n(p.b), exact)),
  "maths.jr.median-range": (p, exact) => {
    const data = String(p.data).split(",").map(Number).sort((x, y) => x - y);
    expect(new Set(data).size).toBe(data.length);
    if (n(p.askMedian) === 1) expect(data[Math.floor(data.length / 2)]).toBe(exact);
    else expect(data[data.length - 1] - data[0]).toBe(exact);
  },

  "cs.ipv4-subnet-usable-hosts": (p, exact) => {
    const prefix = n(p.prefix);
    const hostBits = 32 - prefix;
    const totalAddresses = 2 ** hostBits;
    const independentlyCalculated = totalAddresses - 2;
    expect(prefix).toBeGreaterThanOrEqual(25);
    expect(prefix).toBeLessThanOrEqual(29);
    expect(hostBits).toBe(n(p.hostBits));
    expect(totalAddresses).toBe(n(p.totalAddresses));
    expect(independentlyCalculated).toBe(n(p.usableHosts));
    expect(exact).toBe(independentlyCalculated);
  },


  "cs.packet-header-overhead": (p,e) => { const count=n(p.packetCount),payload=n(p.payloadBytes),header=n(p.headerBytes); expect(e).toBe(count*(payload+header)); expect(n(p.totalBytes)).toBe(e); expect(n(p.overheadBytes)).toBe(count*header); },
  "cs.parity-bit-calculation": (p,e) => {
    const bits=String(p.bits), ones=[...bits].filter(bit=>bit==="1").length, parity=String(p.parity);
    expect(ones).toBe(n(p.ones));
    expect(parity==="even" ? (ones+n(p.parityBit))%2===0 : (ones+n(p.parityBit))%2===1).toBe(true);
    expect(e).toBe(n(p.parityBit));
    expect(e).toBe(parity==="even" ? ones%2 : (ones+1)%2);
  },
  "cs.network-transmission-time": (p,e) => {
    const sizeMB=n(p.sizeMB), rate=n(p.rateMbps);
    const independent=sizeMB*8/rate;
    expect(sizeMB).toBeGreaterThan(0);
    expect(rate).toBeGreaterThan(0);
    expect(independent).toBe(n(p.time));
    expect(e).toBe(independent);
  },


  "physics.derived-absolute-uncertainty": (p,e) => { const independentlyAdded = n(p.dx) + n(p.dy); expect(e).toBe(independentlyAdded); expect(e).toBe(n(p.total)); },
  "physics.derived-percentage-uncertainty": (p,e) => { const independentlyAdded = n(p.dx) + n(p.dy); expect(e).toBe(independentlyAdded); expect(e).toBe(n(p.total)); },
  "physics.hydrostatic-pressure": (p,e) => { const independentlyCalculated = n(p.density) * 9.81 * n(p.depth); near(e, independentlyCalculated); near(e, n(p.pressure)); },
  "physics.upthrust": (p,e) => { const independentlyCalculated = n(p.density) * 9.81 * n(p.volume); near(e, independentlyCalculated); near(e, n(p.force)); },
  "physics.electrical-resistivity": (p,e) => { const independentlyCalculated = n(p.rho) * n(p.length) / n(p.area); near(e, independentlyCalculated); near(e, n(p.resistance)); },
  "physics.displacement-from-velocity-time-graph": (p,e) => { const independentlyCalculated = (n(p.v1) + n(p.v2)) * n(p.time) / 2; expect(e).toBe(independentlyCalculated); expect(e).toBe(n(p.displacement)); },
  "physics.velocity-from-displacement-time-graph": (p,e) => { const independentlyCalculated = (n(p.s2) - n(p.s1)) / (n(p.t2) - n(p.t1)); expect(e).toBe(independentlyCalculated); expect(e).toBe(n(p.velocity)); },

};

describe("generator catalogue", () => {
  it("has a unique id and an independent check for every generator", () => {
    const ids = ALL_GENERATORS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(INDEPENDENT[id], `missing independent check for ${id}`).toBeTypeOf("function");
    expect(ALL_GENERATORS.length).toBeGreaterThanOrEqual(35);
  });

  for (const generator of ALL_GENERATORS) {
    describe(generator.id, () => {
      it("builds valid, deterministic, independently-correct questions across many seeds", () => {
        for (const seed of SEEDS) {
          const item = generator.build(createRng(seed));
          expect(item.question.trim().length).toBeGreaterThan(10);
          expect(Number.isFinite(item.numeric.exact)).toBe(true);
          expect(item.numeric.tolerance).toBeGreaterThan(0);
          expect(item.working.length).toBeGreaterThan(0);
          expect(item.marks).toBeGreaterThanOrEqual(1);
          expect(item.question).not.toMatch(/NaN|undefined|Infinity/);
          expect(generator.build(createRng(seed))).toEqual(item);
          INDEPENDENT[generator.id](item.params as P, item.numeric.exact);
        }
      });

      it("accepts its own displayed answer and rejects a clearly wrong one", () => {
        for (const seed of SEEDS.slice(0, 80)) {
          const item = generator.build(createRng(seed));
          const shown = formatAnswer(item.numeric);
          expect(markNumeric(shown, item.numeric).correct, `${generator.id} rejected its own answer "${shown}"`).toBe(true);
          const wrong = item.numeric.exact + Math.max(10 * item.numeric.tolerance, Math.abs(item.numeric.exact) * 0.2, 5);
          expect(markNumeric(String(wrong), item.numeric).correct).toBe(false);
        }
      });
    });
  }
});

describe("formulaMass", () => {
  it("matches hand-calculated relative formula masses", () => {
    expect(formulaMass("H2O")).toBeCloseTo(18.0, 5);
    expect(formulaMass("CaCO3")).toBeCloseTo(100.1, 5);
    expect(formulaMass("Mg(OH)2")).toBeCloseTo(58.3, 5);
    expect(formulaMass("Al2O3")).toBeCloseTo(102.0, 5);
    expect(formulaMass("CuSO4")).toBeCloseTo(159.6, 5);
    expect(formulaMass("H2SO4")).toBeCloseTo(98.1, 5);
    expect(Object.keys(AR)).toContain("Mg");
  });
});



describe("Cambridge AS Mathematics Pure 1 practice coverage", () => {
  it("matches coordinate geometry practice by learner-facing topic", () => {
    const coordinate = matchGenerators("Mathematics", "Coordinate geometry").map((item) => item.id);
    expect(coordinate).toContain("maths.gradient");
    expect(coordinate).toContain("maths.coordinate-distance");
    expect(coordinate).toContain("maths.coordinate-midpoint-x");
    const trigonometry = matchGenerators("Mathematics", "Trigonometry").map((item) => item.id);
    expect(trigonometry).toContain("maths.trig-equation-sine");
    expect(trigonometry).toContain("maths.trig-equation-cosine");
    expect(trigonometry).toContain("maths.trig-equation-tangent");
    expect(coordinate).toContain("maths.coordinate-line-intercept");
  });

  it("matches statistics practice by learner-facing topic", () => { const stats=matchGenerators("Mathematics", "Statistics").map(item=>item.id); expect(stats).toContain("maths.variance"); expect(stats).toContain("maths.sample-standard-deviation"); });
  it("matches A-Level sampling and estimation practice by syllabus topic", () => {
    const sampling = matchGenerators("Mathematics", "Sampling and estimation").map(item => item.id);
    expect(sampling).toContain("maths.sample-mean-standard-error");
    expect(sampling).toContain("maths.sample-proportion-confidence-margin");
  });

  it("matches complex-number multiplication through the A-Level topic", () => {
    const complex = matchGenerators("Mathematics", "Complex numbers").map((item) => item.id);
    expect(complex).toContain("maths.complex-multiplication-real-part");
    expect(complex).toContain("maths.complex-division-real-part");
    expect(complex).toContain("maths.complex-modulus");
    expect(complex).toContain("maths.complex-argument");
    expect(complex).toContain("maths.complex-polar-product-modulus");
    expect(complex).toContain("maths.complex-polar-quotient-argument");
    expect(complex).toContain("maths.complex-square-root-cartesian");
    expect(complex).toContain("maths.complex-conjugate-root-factor");
  });

  it("matches differential equations through the A-Level topic", () => {
    const items=matchGenerators("Mathematics", "Differential equations").map(item=>item.id);
    expect(items).toContain("maths.differential-equation-power");
  });

  it("matches circular measure by learner-facing topic", () => {
    const circular = matchGenerators("Mathematics", "Circular measure").map((item) => item.id);
    expect(circular).toContain("maths.circular-measure-arc-length");
    expect(circular).toContain("maths.circular-measure-sector-area");
  });

  it("matches the AS/A Level differentiation methods that have dedicated practice", () => {
    const vectors = matchGenerators("Mathematics", "Vectors").map((item) => item.id);
    expect(vectors).toContain("maths.vector-angle-dot-product");
    const numerical = matchGenerators("Mathematics", "Numerical solution of equations").map((item) => item.id);
    expect(numerical).toContain("maths.fixed-point-iteration-two-steps");
    expect(numerical).toContain("maths.fixed-point-iteration-root-three-steps");
    const integration = matchGenerators("Mathematics", "Integration").map((item) => item.id);
    expect(integration).toContain("maths.definite-integral");
    expect(integration).toContain("maths.trapezium-rule-estimate");
    expect(integration).toContain("maths.integration-by-parts-x-cos");
    expect(integration).toContain("maths.partial-fractions-log-integral");
    expect(integration).toContain("maths.integration-substitution-power");
    const discrete = matchGenerators("Mathematics", "Discrete random variables").map((item) => item.id);
    expect(discrete).toContain("maths.binomial-exact-probability");
    expect(discrete).toContain("maths.geometric-first-success");
    expect(discrete).toContain("maths.binomial-variance");
    const differentiation = matchGenerators("Mathematics", "Differentiation").map((item) => item.id);
    expect(differentiation).toContain("maths.differentiate-at-point");
    expect(differentiation).toContain("maths.chain-rule-power");
    expect(differentiation).toContain("maths.product-rule-linear-factors");
    expect(differentiation).toContain("maths.quotient-rule-linear-functions");
  });
});


  it("matches complex locus geometry under complex numbers", () => {
    const complex = matchGenerators("Mathematics", "Complex numbers").map((item) => item.id);
    expect(complex).toContain("maths.complex-locus-circle-maximum-modulus");
  });
  it("matches vector resolution under the AS scalars-and-vectors topic", () => {
    const vectors = matchGenerators("Physics", "Scalars and vectors").map((item) => item.id);
    expect(vectors).toContain("physics.vector-resolution-horizontal");
  });

  it("matches A-Level thermal energy practice under temperature", () => {
    const temperature = matchGenerators("Physics", "Temperature").map((item) => item.id);
    expect(temperature).toContain("physics.specific-heat-capacity-energy");
  });

  it("matches equilibrium and turning-effect practice under moments", () => {
    const moments = matchGenerators("Physics", "Moments").map((item) => item.id);
    expect(moments).toContain("physics.moment-of-force");
    expect(moments).toContain("physics.equilibrium-moments-beam");
  });


  it("matches standardisation questions under the normal distribution syllabus topic", () => {
    const normal = matchGenerators("Mathematics", "The normal distribution").map((item) => item.id);
    expect(normal).toContain("maths.normal-upper-tail-quantile");
  });


  it("matches Poisson probability questions under the Poisson distribution syllabus topic", () => {
    const poisson = matchGenerators("Mathematics", "The Poisson distribution").map((item) => item.id);
    expect(poisson).toContain("maths.poisson-exact-probability");
  });

describe("Computer Science syllabus practice coverage", () => {
  it("matches pseudocode tracing and array questions by learner-facing topic", () => {
    const pseudocode = matchGenerators("Computer Science", "Algorithms and pseudocode").map((item) => item.id);
    expect(pseudocode).toContain("cs.pseudocode-assignment-trace");
    expect(pseudocode).toContain("cs.pseudocode-loop-accumulator");
    expect(pseudocode).toContain("cs.pseudocode-nested-loops");
    expect(pseudocode).toContain("cs.procedure-parameter-return");
    expect(pseudocode).toContain("cs.local-global-variable-trace");
    expect(pseudocode).toContain("cs.repeat-until-trace");
    expect(pseudocode).toContain("cs.while-loop-trace");
    expect(pseudocode).toContain("cs.selection-counter-trace");
    expect(pseudocode).toContain("cs.array-parameter-subroutine");
    const arrays = matchGenerators("Computer Science", "Arrays and data structures").map((item) => item.id);
    expect(arrays).toContain("cs.array-element-update");
    expect(arrays).toContain("cs.array-traversal-accumulator");
    expect(arrays).toContain("cs.stack-operation-trace");
    expect(arrays).toContain("cs.queue-operation-trace");
    expect(arrays).toContain("cs.circular-queue-wraparound");
    expect(arrays).toContain("cs.linked-list-traversal");
    expect(arrays).toContain("cs.linked-list-delete-node");
    expect(arrays).toContain("cs.linked-list-insert-node");
    expect(arrays).toContain("cs.procedure-array-mutation-return");
    const logic = matchGenerators("Computer Science", "Boolean logic").map((item) => item.id);
    expect(logic).toContain("cs.boolean-expression-evaluation");
    const sorting = matchGenerators("Computer Science", "Sorting algorithms").map((item) => item.id);
    expect(sorting).toContain("cs.bubble-sort-first-pass");
    expect(sorting).toContain("cs.bubble-sort-comparisons");
    expect(sorting).toContain("cs.insertion-sort-shifts");
    expect(sorting).toContain("cs.selection-sort-comparisons");
    expect(sorting).toContain("cs.merge-sort-comparisons");
    const searching = matchGenerators("Computer Science", "Searching algorithms").map((item) => item.id);
    expect(searching).toContain("cs.linear-search-comparisons");
    expect(searching).toContain("cs.binary-search-comparisons");
  });

  it("builds a reproducible pseudocode practice set without an AI provider", () => {
    const options = { subject: "Computer Science", topic: "pseudocode", difficulty: "medium", count: 6, seed: 9618 };
    const first = buildEngineExam(options);
    const second = buildEngineExam(options);
    expect(first).not.toBeNull();
    expect(first?.questions).toHaveLength(6);
    expect(first?.questions).toEqual(second?.questions);
    expect(first?.questions.every((question) => question.modelAnswer && question.markingCriteria)).toBe(true);
  });
});

describe("Cambridge Computer Science practice coverage", () => {
  it("matches processor register-trace practice through the learner-facing topic", () => {
    const processor = matchGenerators("Computer Science", "Processor").map((item) => item.id);
    expect(processor).toContain("cs.cpu-fetch-decode-execute-trace");
  });

  it("matches memory capacity practice through the learner-facing topic", () => {
    const memory = matchGenerators("Computer Science", "Memory").map((item) => item.id);
    expect(memory).toContain("cs.memory-addressable-capacity");
  });

  it("matches Boolean circuit practice through the learner-facing topic", () => {
    const logic = matchGenerators("Computer Science", "Logic gates").map((item) => item.id);
    expect(logic).toContain("cs.logic-gates-combined-output");
  });
});

describe("Cambridge AS Physics practice coverage", () => {
  it("matches momentum and impulse questions through the learner-facing topic", () => {
    const momentum = matchGenerators("Physics", "Momentum").map((item) => item.id);
    expect(momentum).toContain("physics.momentum-collision");
    expect(momentum).toContain("physics.momentum-opposite-directions");
    expect(momentum).toContain("physics.impulse-from-force-time");
    expect(momentum).toContain("physics.final-velocity-from-impulse");
    expect(momentum).toContain("physics.impulse-change-in-momentum");
    expect(momentum).toContain("physics.impulse-triangular-force-time-graph");
    expect(momentum).toContain("physics.impulse-trapezoidal-force-time-graph");
    expect(momentum).toContain("physics.momentum-two-stage-collisions");
  });

  it("matches work and energy questions through the learner-facing topic", () => {
    const workEnergy = matchGenerators("Physics", "Work, energy and power").map((item) => item.id);
    expect(workEnergy).toContain("physics.work-done");
    expect(workEnergy).toContain("physics.elastic-potential-energy");
    expect(workEnergy).toContain("physics.kinetic-energy");
    expect(workEnergy).toContain("physics.gravitational-pe");
    expect(workEnergy).toContain("physics.power");
    expect(workEnergy).toContain("physics.power-from-force-velocity");
    expect(workEnergy).toContain("physics.efficiency-energy");
    expect(workEnergy).toContain("physics.useful-power-efficiency");
  });
});

describe("Cambridge networking practice coverage", () => {
  it("matches network arithmetic through networking syllabus topics", () => {
    const networks = matchGenerators("Computer Science", "Networks and communication").map((item) => item.id);
    expect(networks).toContain("cs.ipv4-subnet-usable-hosts");
    expect(networks).toContain("cs.network-transmission-time");
    const dataRepresentation = matchGenerators("Computer Science", "Data representation").map((item) => item.id);
    expect(dataRepresentation).toContain("cs.parity-bit-calculation");
  });

  it("builds reproducible network practice without an AI provider", () => {
    const options = { subject: "Computer Science", topic: "Networks and communication", difficulty: "medium", count: 4, seed: 9618 };
    const first = buildEngineExam(options);
    const second = buildEngineExam(options);
    expect(first).not.toBeNull();
    expect(first?.questions).toHaveLength(4);
    expect(first?.questions).toEqual(second?.questions);
    expect(first?.questions.every((question) => question.numeric && question.modelAnswer)).toBe(true);
  });
});
