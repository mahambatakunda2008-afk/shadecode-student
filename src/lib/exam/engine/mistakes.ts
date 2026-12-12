/**
 * src/lib/exam/engine/mistakes.ts
 *
 * The classic wrong answers for each question type, computed from the same
 * parameters as the question. A wrong answer that matches one gets a specific,
 * kind hint ("you forgot the ½") instead of a bare "incorrect", and the mistake
 * id is recorded so the platform can learn which mistakes are common.
 *
 * This is expert knowledge written down, not a model: it is exact, instant and
 * works from the very first student.
 */

import { formulaMassIgnoringCounts } from "./generators/chemistry";
import { JUNIOR_MISTAKES } from "./generators/mathsJuniorMistakes";
import { mistakeAllowance, type NumericMistake } from "./numeric";

type P = Record<string, number | string>;
type Entry = [value: number, id: string, hint: string];
const n = (value: number | string) => Number(value);
const factorial = (value: number): number => (value <= 1 ? 1 : value * factorial(value - 1));

const CORE_MISTAKES: Record<string, (p: P, exact: number) => Entry[]> = {

  "maths.complex-modulus": (p) => [
    [n(p.a) + n(p.b), "added-components", "The modulus is not the sum of the real and imaginary parts. Use Pythagoras: square both components, add, then take the square root."],
    [n(p.squaredModulus), "stopped-at-squared-modulus", "You have found |z|². Take the square root to obtain the modulus |z|."],
  ],









  "maths.normal-between-thresholds": (p) => [
    [n(p.upperArea), "used-upper-cumulative-area", "That is the area below the upper boundary only. Subtract the cumulative area below the lower boundary as well."],
    [n(p.lowerArea), "used-lower-cumulative-area", "That is the area below the lower boundary. The required region is between both boundaries."],
    [1-(n(p.upperArea)-n(p.lowerArea)), "used-complementary-region", "You have found the area outside the interval. Subtract the lower cumulative area from the upper cumulative area."],
  ],
  
  "maths.binomial-normal-continuity-probability": (p) => [
    [n(p.uncorrectedProbability), "omitted-continuity-correction", "For P(X ≤ k), include the half-unit by using k + 0.5 as the normal boundary before standardising."],
    [n(p.reversedCorrectionProbability), "corrected-in-wrong-direction", "The upper-tail edge for P(X ≤ k) moves to k + 0.5, not k − 0.5."],
    [1-n(p.exact), "used-complementary-tail", "The question asks for the area to the left of the corrected boundary. Do not give the upper-tail complement."],
  ],
  "maths.binomial-normal-continuity-interval": (p) => [
    [n(p.uncorrectedProbability), "omitted-both-continuity-corrections", "For an inclusive interval, move the lower boundary down by 0.5 and the upper boundary up by 0.5 before standardising."],
    [n(p.wrongLowerCorrectionProbability), "moved-lower-boundary-up", "The lower edge of an inclusive integer interval is lower − 0.5, not lower + 0.5."],
    [n(p.upperArea), "used-upper-cumulative-area", "That is the area below the upper boundary only. Subtract the cumulative area below the corrected lower boundary."],
  ],
  "maths.binomial-normal-continuity-upper-tail": (p) => [
    [n(p.uncorrectedProbability), "omitted-continuity-correction", "For P(X ≥ k), the continuous normal boundary is k − 0.5. Subtract the half-unit before standardising."],
    [n(p.reversedCorrectionProbability), "corrected-in-wrong-direction", "The lower edge for an upper-tail probability moves to k − 0.5, not k + 0.5."],
    [n(p.cumulative), "used-lower-tail", "The table value is the area to the left of z. The question asks for the area to the right, so subtract it from 1."],
  ],
  "maths.continuous-pdf-linear-probability": (p) => [
    [n(p.upper)-n(p.lower), "used-width-only", "Probability is the area under the density curve, not simply the interval width. Integrate f(x) over the interval."],
    [n(p.upper)*n(p.upper)-n(p.lower)*n(p.lower), "forgot-half-factor", "Integrating x/2 gives x²/4. Keep the factor of one half when finding the area."],
    [1, "assumed-total-probability", "The total area under the density is 1, but the question asks for the area over only the specified interval."],
  ],
  "maths.continuous-pdf-mean": (p) => [
    [n(p.secondMoment), "calculated-second-moment", "You have found E(X²). For the mean, integrate x f(x), not x² f(x)."],
    [0.5, "used-uniform-mean", "This density is not uniform. Weight each value by its density and integrate x f(x)."],
    [1, "used-upper-endpoint", "The mean is a weighted average over the interval, not its upper endpoint."],
  ],
  "maths.linear-combination-independent-variance": (p) => [
    [n(p.coefficientX)*n(p.varianceX)+n(p.coefficientY)*n(p.varianceY), "forgot-squared-coefficients", "When scaling a random variable by a, its variance is multiplied by a². Square both coefficients."],
    [n(p.coefficientX)**2*n(p.varianceX)-n(p.coefficientY)**2*n(p.varianceY), "subtracted-independent-variances", "For independent variables, the variances add even when the expression contains a subtraction."],
    [n(p.coefficientX)*n(p.coefficientX)*n(p.varianceX)+n(p.coefficientY)*n(p.varianceY), "squared-only-one-coefficient", "Both coefficients must be squared before multiplying by their respective variances."],
  ],
  "maths.sample-proportion-confidence-margin": (p) => [
    [1.645*n(p.standardError), "used-90-percent-critical-value", "You used the 90% critical value 1.645. A 95% confidence interval requires 1.96."],
    [n(p.standardError), "omitted-critical-value", "The standard error is only the half-width before applying the 95% critical value. Multiply it by 1.96."],
    [1.96*n(p.sampleProportion)*(1-n(p.sampleProportion))/n(p.sampleSize), "forgot-square-root", "The standard error contains the square root of p̂(1 − p̂)/n. Take the square root before multiplying by 1.96."],
  ],
  "maths.sample-mean-standard-error": (p) => [
    [n(p.populationStandardDeviation)/n(p.sampleSize), "divided-by-n", "The standard deviation of the sample mean is σ divided by √n, not by n."],
    [n(p.populationStandardDeviation)**2/n(p.sampleSize), "gave-variance-not-standard-deviation", "That is the variance of the sample mean. Take its square root to obtain the standard deviation."],
    [n(p.populationStandardDeviation), "used-population-standard-deviation", "Averaging n independent observations reduces the spread of the sample mean by a factor of √n."],
  ],
  "maths.normal-mean-hypothesis-test-statistic": (p) => [
    [n(p.sampleMean)-n(p.hypothesisedMean), "omitted-standard-error", "The difference in means must be divided by the standard error σ/√n to obtain the z test statistic."],
    [(n(p.sampleMean)-n(p.hypothesisedMean))/n(p.populationStandardDeviation), "used-sigma-not-standard-error", "Use σ/√n, not σ alone. The sampling distribution of the sample mean has a smaller standard deviation."],
    [(n(p.hypothesisedMean)-n(p.sampleMean))/n(p.standardError), "reversed-test-statistic", "For the upper-tailed alternative, calculate (sample mean − hypothesised mean)/standard error."],
  ],
  "maths.binomial-normal-continuity-z": (p) => [
    [(n(p.boundary)-n(p.mean))/n(p.standardDeviation), "omitted-continuity-correction", "For X ≤ k, the continuous normal boundary is k + 0.5. Add the half-unit before standardising."],
    [(n(p.boundary)-0.5-n(p.mean))/n(p.standardDeviation), "corrected-in-wrong-direction", "For P(X ≤ k), extend the boundary upwards to k + 0.5, not downwards."],
    [n(p.boundary), "reported-binomial-boundary", "Standardise the boundary by subtracting the normal mean and dividing by its standard deviation."],
  ],
"maths.normal-below-threshold": (p) => [
    [1-n(p.probability), "used-upper-tail", "The table value selected is the area to the left of z. You have taken the complementary upper-tail area."],
    [n(p.z), "reported-standard-score", "The z-score is an intermediate value, not the probability. Read the cumulative probability from the standard normal table."],
    [0.5, "assumed-symmetry-at-mean", "The threshold is above the mean, so the cumulative probability must be greater than 0.5."],
  ],
  "maths.binomial-variance": (p) => [
    [n(p.trials)*n(p.probability), "used-binomial-mean", "That is the mean np. For the variance, multiply by the probability of failure (1 − p) as well."],
    [n(p.trials)*n(p.probability)**2*(1-n(p.probability)), "squared-success-probability", "The binomial variance is np(1 − p), not np²(1 − p)."],
    [n(p.trials)*n(p.probability)*(1-n(p.probability))**2, "squared-failure-probability", "Use one factor of p and one factor of (1 − p): np(1 − p)."],
  ],
  "maths.poisson-exact-probability": (p) => [
    [Math.exp(-n(p.lambda))*n(p.lambda)**n(p.events), "omitted-factorial", "Divide by r factorial. It accounts for the different orderings of the r events."],
    [Math.exp(-n(p.lambda))*n(p.lambda)**(n(p.events)+1)/n(p.factorial), "power-one-too-large", "The power of λ is exactly the number of events r, not r + 1."],
    [Math.exp(n(p.lambda))*n(p.lambda)**n(p.events)/n(p.factorial), "positive-exponential", "The Poisson formula contains e to the power −λ, not e to the power λ."],
  ],
  "maths.normal-upper-tail-quantile": (p) => [
    [n(p.mean)-n(p.z)*n(p.standardDeviation), "used-lower-tail", "The question gives an upper-tail probability, so x is above the mean. Add zσ to the mean."],
    [n(p.mean)+n(p.z)/n(p.standardDeviation), "divided-by-standard-deviation", "Rearranging z = (x − μ)/σ gives x = μ + zσ. Multiply by the standard deviation."],
    [n(p.mean)+n(p.standardDeviation), "ignored-standard-score", "The z-value from the normal table is not necessarily 1. Use the stated upper-tail probability to select the correct z-value."],
  ],
  "maths.geometric-first-success": (p) => [
    [n(p.probability)**n(p.trial), "used-success-every-trial", "Only the final trial is a success. The preceding trials are failures, each with probability 1 − p."],
    [(1-n(p.probability))**n(p.trial)*n(p.probability), "one-extra-failure", "There are r − 1 failures before the first success on trial r, not r failures."],
    [(1-n(p.probability))**(n(p.trial)-1), "stopped-before-success", "Include the probability p of success on the final trial after the r − 1 failures."],
  ],
  "maths.binomial-exact-probability": (p) => [
    [n(p.combinations)*n(p.probability)**n(p.successes)*(1-n(p.probability))**(n(p.trials)-n(p.successes)-1), "one-fewer-failure-factor", "The exponent of (1 − p) is n − r. Count every trial that is not a success."],
    [n(p.combinations)*n(p.probability)**(n(p.trials)-n(p.successes))*(1-n(p.probability))**n(p.successes), "swapped-success-and-failure-powers", "The power of p is the number of successes r. The power of (1 − p) is n − r."],
    [n(p.probability)**n(p.successes)*(1-n(p.probability))**(n(p.trials)-n(p.successes)), "omitted-combination-factor", "There are nCr different arrangements of r successes among n trials. Include the binomial coefficient."],
  ],
  "maths.integration-substitution-power": (p) => [
    [(2**(n(p.power)+1)+1)/(n(p.power)+1), "added-lower-limit", "Subtract the value of the antiderivative at u = 1 from its value at u = 2."],
    [(2**n(p.power)-1)/n(p.power), "forgot-power-rule-increment", "When integrating uⁿ, increase the power to n+1 and divide by n+1."],
  ],
  "maths.complex-locus-circle-maximum-modulus": (p) => [
    [Math.max(Math.abs(n(p.a)),Math.abs(n(p.b)))+n(p.radius), "used-coordinate-component", "The centre's distance from the origin is √(a²+b²), not the larger coordinate component."],
    [Math.hypot(n(p.a),n(p.b))-n(p.radius), "found-minimum-modulus", "For the greatest modulus, move from the origin through the centre and out to the far side of the circle. Add the radius."],
  ],
  "maths.partial-fractions-log-integral": (p) => [
    [n(p.a)*Math.log(1.5)+n(p.b)*Math.log(2), "swapped-partial-fractions", "Keep each coefficient with its own denominator: A/(x+1) integrates to A ln(x+1), and B/(x+2) to B ln(x+2)."],
    [n(p.a)*Math.log(2)+n(p.b)*Math.log(3), "used-upper-log-only", "A definite logarithmic integral requires evaluating the antiderivative at both 1 and 0."],
  ],
  "maths.integration-by-parts-x-cos": (p) => [
    [Math.PI / (2 * n(p.k) ** 2) + 1 / (n(p.k) ** 2), "wrong-boundary-sign", "Evaluate the antiderivative at the upper limit minus the lower limit. The cosine boundary contribution at zero is subtracted."],
    [Math.PI / (2 * n(p.k) ** 2), "omitted-cosine-boundary-term", "The antiderivative contains both x sin(kx)/k and cos(kx)/k². Evaluate both at both limits."],
  ],
  "maths.complex-square-root-cartesian": (p) => [
    [n(p.v), "used-imaginary-part-as-real", "Use a² = (|z| + Re(z)) ÷ 2 for the positive real part of the square root."],
    [Math.sqrt(n(p.modulus)), "used-modulus-as-root-part", "The modulus of z is a² + b², not the real part a. Use the half-sum formula."],
  ],
  "maths.complex-conjugate-root-factor": (p) => [
    [n(p.real) * n(p.real) - n(p.imaginary) * n(p.imaginary), "subtracted-conjugate-product", "Multiplying conjugates gives a² + b² because i² = −1 and the imaginary cross-terms cancel."],
    [2 * n(p.real), "used-wrong-linear-sign", "Expand (x − z)(x − z̄). The coefficient of x is minus the sum of the roots."],
  ],
  "maths.complex-argument": (p) => [
    [Math.atan2(n(p.b), n(p.a)) * 180 / Math.PI + (n(p.a) < 0 ? (n(p.b) > 0 ? -180 : 180) : 0), "used-reference-angle-only", "Use the signs of both coordinates to select the correct quadrant for the principal argument."],
    [Math.atan2(n(p.a), n(p.b)) * 180 / Math.PI, "swapped-real-and-imaginary-parts", "On an Argand diagram, the real part is the horizontal coordinate and the imaginary part is the vertical coordinate. Use tan θ = Im(z)/Re(z)."],
  ],
  "maths.complex-polar-product-modulus": (p) => [
    [n(p.r1) + n(p.r2), "added-moduli", "For multiplication in polar form, multiply the moduli. Do not add them."],
    [n(p.r1) * n(p.r2) * 2, "doubled-product-modulus", "Use |z₁z₂| = |z₁||z₂| once. There is no extra factor of 2."],
  ],
  "maths.complex-polar-quotient-argument": (p) => [
    [n(p.theta1) + n(p.theta2), "added-arguments-for-division", "For division in polar form, subtract the denominator's argument from the numerator's argument."],
    [n(p.theta2) - n(p.theta1), "reversed-argument-subtraction", "Keep the order: arg(z₁/z₂) = arg(z₁) − arg(z₂)."],
  ],
  "maths.differential-equation-power": (p) => [
    [n(p.integratedCoefficient)*n(p.x)**n(p.power)+n(p.constant), "did-not-increase-power", "Increase the power by one when integrating xⁿ, then divide the coefficient by n + 1."],
    [n(p.integratedCoefficient)*n(p.x)**(n(p.power)+1), "forgot-integration-constant", "Use the given initial condition to determine the integration constant C before substituting x."],
    [n(p.coefficient)*n(p.x)**n(p.power)+n(p.constant), "differentiated-instead-of-integrated", "You need to integrate dy/dx to obtain y. Apply the power rule for integration."],
  ],
  "maths.complex-division-real-part": (p) => [
    [(n(p.a)*n(p.c)-n(p.b)*n(p.d))/n(p.denominator), "used-wrong-conjugate-sign", "When multiplying by the conjugate, the real numerator is ac + bd. Check the sign created by i² = −1."],
    [n(p.numeratorReal), "forgot-to-divide-by-modulus-squared", "After multiplying by the conjugate, divide the real numerator by c² + d²."],
    [(n(p.a)*n(p.c)+n(p.b)*n(p.d))/(n(p.c)*n(p.c)), "used-only-real-part-of-denominator", "The denominator is the modulus squared: c² + d², not c² alone."],
  ],
  "maths.complex-multiplication-real-part": (p) => [
    [n(p.a) * n(p.c) + n(p.b) * n(p.d), "forgot-i-squared-negative", "When multiplying the imaginary terms, use i² = −1. Their product subtracts from the real part."],
    [n(p.a) * n(p.c), "ignored-imaginary-product", "The product of the two imaginary terms also contributes to the real part because i² = −1."],
    [-n(p.b) * n(p.d), "ignored-real-product", "Include the product of the two real terms as well as the imaginary-term contribution."],
  ],
  "maths.sample-standard-deviation": (p) => [ [n(p.sumSquares) / (String(p.data).split(",").length - 1), "reported-variance", "That is the sample variance. Take the square root to obtain standard deviation."], [Math.sqrt(n(p.sumSquares) / String(p.data).split(",").length), "used-population-denominator", "This is a sample. Divide the squared deviations by n − 1, not n."], ],
  "maths.linear-equation-brackets": (p) => [[n(p.c),"forgot-divide","Divide both sides by the coefficient outside the brackets first."],[n(p.c)/n(p.a)+n(p.b),"sign-slip","Check the sign when moving the constant term." ]],
  "maths.indices-negative-power": (p) => [[n(p.base)**n(p.power),"forgot-reciprocal","A negative index means take the reciprocal of the positive power."],[1/(n(p.base)**(n(p.power)-1)),"power-off-by-one","The exponent's magnitude stays the same. Only take the reciprocal." ]],




  "maths.trig-equation-cosine": (p) => [
    [n(p.theta), "gave-principal-cosine-solution", "That is the smaller principal solution. The larger solution in this interval is 360° − θ."],
    [180 - n(p.theta), "used-second-quadrant-reflection", "Cosine is negative in the second quadrant. The second positive solution is in the fourth quadrant: 360° − θ."],
  ],
  "maths.trig-equation-tangent": (p) => [
    [n(p.theta), "gave-principal-tangent-solution", "That is the principal solution. Tangent repeats every 180°, so add 180° for the larger solution."],
    [180 - n(p.theta), "used-cosine-reflection", "For tangent, use its 180° period. The second solution is θ + 180°, not 180° − θ."],
  ],
  "maths.trig-equation-sine": (p) => [
    [n(p.theta), "gave-acute-solution", "That is the acute solution. Sine is also positive in the second quadrant, so use 180° − θ for the larger solution."],
    [180 + n(p.theta), "used-reflex-angle", "The interval ends at 180°. Reflect the acute angle in 180°, not 360°."],
  ],
  "maths.coordinate-distance": (p) => [
    [n(p.dx) + n(p.dy), "added-coordinate-changes", "Distance is not the sum of the horizontal and vertical changes. Use Pythagoras: √(Δx² + Δy²)."],
    [n(p.squared), "stopped-at-distance-squared", "You have found the square of the distance. Take the square root for the distance itself."],
  ],
  "maths.coordinate-midpoint-x": (p) => [
    [n(p.x2), "used-second-endpoint", "The midpoint is halfway between both endpoints. Add the two x-coordinates and divide by 2."],
    [n(p.x1), "used-first-endpoint", "Do not use just the first endpoint. Average the two x-coordinates."],
  ],
  "maths.coordinate-line-intercept": (p) => [
    [n(p.y) - n(p.x), "ignored-gradient", "Use y = mx + c and substitute the gradient as well as the point."],
    [n(p.y) + n(p.m) * n(p.x), "wrong-sign-rearrangement", "Rearrange y = mx + c to c = y − mx. Keep the subtraction."],
  ],
  "maths.quadratic-completing-square-minimum": (p) => [
    [n(p.h), "gave-turning-point-x", "That is the x-coordinate of the turning point. The question asks for the minimum y-value."],
    [n(p.c), "gave-constant-term", "The constant term is not generally the minimum. Complete the square to find the vertex."],
  ],
  "maths.circular-measure-arc-length": (p) => [
    [0.5 * n(p.r) * (n(p.thetaTenths) / 10), "used-half-sector-factor", "For arc length use rθ. The one-half factor belongs to the sector-area formula."],
    [n(p.r) ** 2 * (n(p.thetaTenths) / 10), "used-radius-squared", "Arc length uses the radius once, not r². Check whether the question asks for length or area."],
  ],
  "maths.circular-measure-sector-area": (p) => [
    [n(p.r) * (n(p.thetaTenths) / 10), "gave-arc-length", "That is the arc length rθ. Sector area is ½r²θ."],
    [(Math.PI * n(p.r) ** 2 * (n(p.thetaTenths) / 10)) / 360, "treated-radians-as-degrees", "The angle is already in radians. Do not divide by 360 or multiply by π/180."],
  ],
  "maths.quadratic-roots": (p) => [
    [n(p.low), "other-root", "That is the smaller root. The question asks for the larger one."],
    [-n(p.high), "sign-slip", "Check the sign: if (x − r) = 0 then x = +r."],
  ],
  "maths.discriminant": (p) => [
    [n(p.b) ** 2 - n(p.a) * n(p.c), "forgot-4", "The discriminant is b² − 4ac. Don't forget the 4."],
    [n(p.b) ** 2 + 4 * n(p.a) * n(p.c), "sign-of-4ac", "The 4ac term is subtracted, so mind its sign."],
  ],
  "maths.product-rule-linear-factors": (p) => [
    [n(p.a) * n(p.second), "omitted-second-product-term", "The product rule has two terms: u′v + uv′. Include the derivative of both factors."],
    [n(p.c) * n(p.first), "omitted-first-product-term", "The product rule has two terms: u′v + uv′. Include the derivative of both factors."],
  ],
  "maths.quotient-rule-linear-functions": (p) => {
    const a = n(p.a), c = n(p.c), u = n(p.numeratorAtPoint), v = n(p.denominatorAtPoint);
    return [
      [(a * v - c * u) / v, "forgot-denominator-square", "The quotient rule denominator is v², not v. Square the entire denominator function."],
      [(a * v + c * u) / (v * v), "added-terms", "The quotient rule uses u′v − uv′. The second product is subtracted."],
    ];
  },
  "maths.chain-rule-power": (p) => [
    [n(p.power) * n(p.inside) ** (n(p.power) - 1), "forgot-inner-derivative", "Differentiate the inside as well. The derivative of ax + b is a, so multiply by a."],
    [n(p.a) * n(p.inside) ** n(p.power), "used-original-power", "The power rule reduces the exponent by one and brings the original power to the front."],
  ],
  "maths.differentiate-at-point": (p) => {
    const [a, b, c, d, k] = [n(p.a), n(p.b), n(p.c), n(p.d), n(p.k)];
    return [
      [a * k ** 3 + b * k ** 2 + c * k + d, "evaluated-f", "You evaluated f(x). The question asks for the gradient f′(x)."],
      [3 * a * k * k + b * k + c, "dropped-the-2", "Differentiating bx² gives 2bx. Don't drop the 2."],
    ];
  },
  "maths.definite-integral": (p) => {
    const [a, b, c, k] = [n(p.a), n(p.b), n(p.c), n(p.k)];
    return [
      [3 * a * k * k + 2 * b * k + c, "evaluated-integrand", "You evaluated the expression itself. Integrate first, then substitute the limits."],
      [3 * a * k ** 3 + 2 * b * k ** 2 + c * k, "forgot-to-divide", "When integrating, divide by the new power: xⁿ becomes xⁿ⁺¹ ÷ (n + 1)."],
    ];
  },
  "maths.trapezium-rule-estimate": (p) => {
    const ys = String(p.ordinates).split(",").map(Number);
    const h = n(p.h);
    return [
      [(h / 2) * (ys[0] + ys[4] + ys[1] + ys[2] + ys[3]), "forgot-double-interior", "The interior ordinates are counted twice because each lies at the meeting point of two adjacent trapezia."],
      [(h / 2) * (2 * ys[0] + 2 * ys[4] + 2 * (ys[1] + ys[2] + ys[3])), "doubled-all-ordinates", "Only the interior ordinates are doubled. The first and last ordinates appear once."],
    ];
  },
  "maths.vector-angle-dot-product": (p) => {
    const dot = n(p.dot);
    const denominator = n(p.magnitudeA) * n(p.magnitudeB);
    const cosine = dot / denominator;
    return [
      [Math.asin(Math.min(1, Math.abs(cosine))) * 180 / Math.PI, "used-sine-instead-of-cosine", "The scalar product formula uses cos θ, so isolate θ with the inverse cosine."],
      [dot / denominator, "stopped-at-cosine", "This is cos θ. Apply the inverse cosine to obtain the angle in degrees."],
    ];
  },
  "maths.fixed-point-iteration-root-three-steps": (p) => [
    [n(p.x2), "stopped-after-second-iteration", "The question asks for x₃. Apply the iterative formula once more using x₂."],
    [n(p.x1), "stopped-after-first-iteration", "Continue the sequence from x₁ to x₂ and then x₃. Do not stop after the first substitution."],
    [Math.sqrt(n(p.target)), "used-exact-root-instead-of-iteration", "The question asks for the third approximation x₃, not the exact limiting root."],
  ],
  "maths.fixed-point-iteration-two-steps": (p) => [
    [n(p.x1), "stopped-after-first-iteration", "The question asks for x₂. Substitute the calculated x₁ into the formula one more time."],
    [Math.sqrt(5 + n(p.x0)), "reused-initial-value", "For the second iteration, use x₁, not the original starting value x₀."],
  ],
  "maths.arithmetic-sum": (p) => [
    [n(p.n) * (2 * n(p.a) + (n(p.n) - 1) * n(p.d)), "forgot-half", "Remember the ½: Sₙ = (n/2)(2a + (n − 1)d)."],
    [n(p.a) + (n(p.n) - 1) * n(p.d), "nth-term", "That is the nth term, not the sum of n terms."],
  ],
  "maths.geometric-infinity": (p) => {
    const [a, r] = [n(p.a), n(p.p) / n(p.q)];
    return [
      [a / (1 + r), "sign-of-r", "The sum to infinity is a ÷ (1 − r). The denominator has a minus."],
      [(a * r) / (1 - r), "started-at-second-term", "Start from the first term a, not from ar."],
    ];
  },
  "maths.simultaneous": (p) => [
    [n(p.y), "gave-y", "You found y. The question asks for x."],
    [-n(p.x), "sign-slip", "Check the sign of x when you substitute back."],
  ],
  "maths.logarithm": (p) => [
    [n(p.base) * n(p.n), "multiplied", "A logarithm is the power, not a product: log_b(bⁿ) = n."],
    [n(p.base) ** n(p.n), "gave-the-number", "That is the number inside the log. The answer is the power you raise the base to."],
  ],
  "maths.right-triangle-side": (p) => [
    [n(p.h) * Math.sin(n(p.theta)), "radians-mode", "Your calculator is in radians. Switch it to degrees."],
    [n(p.h) * Math.cos((n(p.theta) * Math.PI) / 180), "used-cosine", "The side opposite the angle uses sine (SOH), not cosine."],
  ],
  "maths.variance": (p) => {
    const data=String(p.data).split(",").map(Number), mean=data.reduce((s,v)=>s+v,0)/data.length;
    const sumSquares=data.reduce((s,v)=>s+(v-mean)**2,0);
    return [
      [sumSquares, "forgot-to-divide", "The sum of squared deviations is not yet the variance. Divide by the number of data values for population variance."],
      [Math.sqrt(sumSquares/data.length), "calculated-standard-deviation", "You calculated standard deviation. Variance is the squared quantity, so do not take the square root."],
    ];
  },
  "maths.discrete-frequency-mean": (p) => {
    const values=String(p.values).split(",").map(Number); const frequencies=String(p.frequencies).split(",").map(Number);
    const total=frequencies.reduce((a,b)=>a+b,0); const weighted=values.reduce((sum,value,i)=>sum+value*frequencies[i],0);
    return [[values.reduce((a,b)=>a+b,0)/values.length,"ignored-frequency","A frequency tells you how many times each value occurs. Use Σfx ÷ Σf."],[weighted/values.length,"divided-by-number-of-distinct-values","Divide the weighted total by the total frequency, not by the number of different x-values."]];
  },
  "maths.mean": (p) => [[String(p.data).split(",").map(Number).reduce((s, v) => s + v, 0), "forgot-to-divide", "Divide the total by how many values there are."]],
  "maths.median": (p) => [[Math.max(...String(p.data).split(",").map(Number)), "used-largest-value", "The median is the middle value after sorting, not the largest value." ]],
  "maths.discrete-random-variable-variance": (p) => {
    const probabilities = [n(p.p0), n(p.p1), n(p.p2), n(p.p3)];
    const mean = probabilities.reduce((sum, probability, value) => sum + value * probability, 0) / 10;
    const secondMoment = probabilities.reduce((sum, probability, value) => sum + value * value * probability, 0) / 10;
    return [
      [secondMoment, "used-second-moment-only", "Variance is E(X²) − [E(X)]². Do not stop at E(X²)."],
      [mean, "used-mean-as-variance", "The mean is E(X), not the variance. Calculate the second moment as well."],
      [secondMoment - mean, "subtracted-mean-once", "The formula requires the square of the mean, not the mean itself."],
    ];
  },
  "maths.discrete-random-variable-expectation": (p) => [
    [1.5, "unweighted-mean", "The outcomes are not equally likely. Multiply each value by its probability before adding."],
    [(n(p.p1) + 2 * n(p.p2) + 3 * n(p.p3)) / 100, "probabilities-squared-scale", "Use x × P(X = x), not x × P(X = x)²."],
    [3, "maximum-outcome", "The expected value is a weighted average of all outcomes, not simply the largest outcome."],
  ],
  "maths.bayes-theorem": (p) => [
    [n(p.prior) / 10, "used-prior-only", "The positive result changes the probability. Use Bayes' theorem and divide the joint probability by the total probability of a positive result."],
    [n(p.likelihoodA) / 10, "used-forward-conditional", "P(positive | A) is not P(A | positive). Reverse the conditional using Bayes' theorem."],
    [n(p.numerator) / (n(p.likelihoodA) * 10 + (10 - n(p.prior)) * n(p.likelihoodNotA)), "omitted-prior-weighting", "Weight each likelihood by the prior probability of its group before finding the total probability."],
  ],
  "maths.conditional-probability": (p) => [
    [n(p.intersection) / 10, "used-joint-probability", "Divide the joint probability by P(B); the question asks for the probability within B."],
    [n(p.denominator) / 10, "used-conditioning-event", "P(B) is the denominator, not the conditional probability itself."],
    [1 - n(p.intersection) / n(p.denominator), "used-complement", "The complement is not required. Apply P(A | B) = P(A ∩ B) / P(B)."],
  ],
  "maths.independent-probability": (p) => [
    [1 / n(p.a), "considered-first-event-only", "For both independent events, multiply their probabilities."],
    [1 / n(p.b), "considered-second-event-only", "You must include the probability of both events."],
    [1 / n(p.a) + 1 / n(p.b), "added-independent-events", "For both events, multiply. Addition is used for mutually exclusive alternatives."],
  ],
  "maths.binomial-coefficient": (p) => [[factorial(n(p.n)) / factorial(n(p.n) - n(p.r)), "permutation", "Order does not matter here, so also divide by r!."]],
  "maths.gradient": (p) => [
    [1 / n(p.m), "inverted", "Gradient is change in y ÷ change in x, not the other way round."],
    [-n(p.m), "sign-slip", "Check the signs when you subtract the coordinates."],
  ],

  "physics.centripetal-force": (p) => [
    [n(p.mass) * n(p.speed) / n(p.radius), "forgot-square-on-speed", "The centripetal force equation contains speed squared: F = mv²/r."],
    [n(p.mass) * n(p.speed) ** 2 * n(p.radius), "multiplied-by-radius", "Radius is in the denominator: F = mv²/r."],
  ],
  "physics.specific-latent-heat-energy": (p) => [
    [n(p.mass) * n(p.specificLatentHeat) / 1000, "divided-by-1000", "Use E = mL with mass in kilograms and specific latent heat in J kg⁻¹. Do not divide the result by 1000 unless converting joules to kilojoules."],
    [n(p.specificLatentHeat), "forgot-mass", "Multiply the specific latent heat by the mass: E = mL."],
    [n(p.mass) * n(p.specificLatentHeat) * 1000, "multiplied-by-1000", "The specific latent heat is already in J kg⁻¹. No factor of 1000 is needed."],
  ],
  "physics.specific-heat-capacity-energy": (p) => [
    [n(p.mass) * n(p.specificHeatCapacity), "forgot-temperature-change", "Thermal energy depends on the temperature change as well: E = mcΔT."],
    [n(p.specificHeatCapacity) * n(p.temperatureChange), "forgot-mass", "Include the mass of the object in E = mcΔT."],
  ],
  "physics.vector-resolution-horizontal": (p) => {
    const force = n(p.force), angle = n(p.angle) * Math.PI / 180;
    return [
      [force * Math.sin(angle), "used-sine-for-horizontal", "The horizontal component is adjacent to the angle, so use F cos θ. Sine gives the vertical component."],
      [force / Math.cos(angle), "divided-by-cosine", "Resolve the force by multiplying its magnitude by cos θ, not dividing."],
    ];
  },
  "physics.equilibrium-moments-beam": (p) => [
    [n(p.knownForce), "ignored-distance-from-pivot", "A force's moment depends on its perpendicular distance from the pivot. Equate the two moments, not the forces."],
    [n(p.knownForce) * n(p.unknownDistanceCm) / n(p.knownDistanceCm), "reversed-distance-ratio", "Set clockwise moment equal to anticlockwise moment, then divide by the distance belonging to the unknown force."],
  ],
  "physics.moment-of-force": (p) => [
    [n(p.force), "ignored-perpendicular-distance", "Moment depends on both force and perpendicular distance from the pivot. Use M = Fd."],
    [n(p.force) * n(p.distanceCm), "forgot-centimetre-conversion", "Convert the distance from centimetres to metres before calculating the moment in N m."],
  ],
  "physics.density": (p) => [
    [n(p.mass) * n(p.volume), "multiplied-instead-of-divided", "Density is mass divided by volume, not mass multiplied by volume."],
    [n(p.volume) / n(p.mass), "inverted-density", "Density is mass per unit volume. Check the order of the division."],
  ],
  "physics.acceleration-from-data": (p) => [
    [n(p.v2) - n(p.v1), "forgot-time-interval", "Acceleration is change in velocity divided by the time interval."],
    [n(p.v2) / n(p.t2), "used-origin-gradient", "Use the two supplied readings to calculate the gradient between them."],
  ],
  "physics.suvat-v": (p) => [[n(p.a) * n(p.t), "forgot-initial-speed", "Add the initial speed: v = u + at."]],
  "physics.suvat-s": (p) => [
    [n(p.u) * n(p.t) + n(p.a) * n(p.t) ** 2, "forgot-half", "The acceleration term has a ½: s = ut + ½at²."],
    [(n(p.u) + n(p.a) * n(p.t)) * n(p.t), "used-final-speed", "Use the average speed (or ut + ½at²), not final speed × time."],
  ],
  "physics.newton-second": (p) => [
    [n(p.applied) / n(p.m), "ignored-friction", "Use the resultant force: the applied force minus friction."],
    [(n(p.applied) + n(p.f)) / n(p.m), "added-friction", "Friction opposes the motion, so subtract it."],
  ],
  "physics.kinetic-energy": (p) => [
    [n(p.m) * n(p.v) ** 2, "forgot-half", "Kinetic energy is ½mv². Don't forget the ½."],
    [0.5 * n(p.m) * n(p.v), "forgot-to-square", "The speed is squared in ½mv²."],
  ],
  "physics.gravitational-pe": (p) => [
    [n(p.m) * 10 * n(p.h), "used-g-10", "Use g = 9.81 m s⁻² as stated in the question."],
    [n(p.m) * n(p.h), "forgot-g", "Multiply by g as well: ΔEp = mgΔh."],
  ],
  "physics.power": (p) => [[n(p.work) * n(p.t), "multiplied", "Power is work divided by time, not multiplied."]],
  "physics.momentum-collision": (p) => [
    [n(p.u1), "ignored-masses", "Use conservation of momentum: m₁u₁ = (m₁ + m₂)v."],
    [(n(p.m1) * n(p.u1)) / n(p.m2), "used-one-mass", "After they stick together both masses move: divide by m₁ + m₂."],
  ],
  "physics.momentum-two-stage-collisions": (p) => [
    [(n(p.m1) * n(p.initialSpeed)) / (n(p.m1) + n(p.m2)), "stopped-after-first-collision", "That is the speed after the first collision only. Apply conservation of momentum again when the joined pair hits the third trolley."],
    [(n(p.m1) * n(p.initialSpeed)) / (n(p.m1) + n(p.m2) + n(p.m3) - 1), "incorrect-final-mass", "After the second collision, all three trolleys move together. Use the sum of all three masses."],
  ],
  "physics.momentum-opposite-directions": (p) => [
    [(n(p.m1) * n(p.u1) + n(p.m2) * n(p.u2)) / (n(p.m1) + n(p.m2)), "treated-directions-as-same", "Opposite directions have opposite signs. Choose a positive direction before adding momentum."],
    [(n(p.m1) * n(p.u1)) / (n(p.m1) + n(p.m2)), "ignored-second-trolley", "Include the momentum of both trolleys, using a negative sign for the trolley moving left."],
  ],
  "physics.parallel-resistors": (p) => [
    [n(p.r1) + n(p.r2), "added-as-series", "That is the series total. For parallel, add the reciprocals."],
    [1 / n(p.r1) + 1 / n(p.r2), "forgot-to-invert", "That is 1/R. Invert it to get R."],
  ],
  "physics.charge-current-time": (p) => [
    [n(p.current) / n(p.time), "divided-by-time", "Charge transferred is current multiplied by time: Q = It."],
    [n(p.time) / n(p.current), "inverted", "Use Q = It. Do not divide time by current."],
    [n(p.current) + n(p.time), "added", "Current is charge transferred per unit time, so rearrange I = Q/t to Q = It."],
  ],
  "physics.microscopic-current": (p, exact) => [
    [exact * 1e6, "area-unit-not-converted", "Convert the cross-sectional area from mm² to m² by multiplying by 10⁻⁶ before using I = Anvq."],
    [exact * 1e3, "drift-speed-unit-not-converted", "Convert the drift speed from mm s⁻¹ to m s⁻¹ by multiplying by 10⁻³."],
    [exact / 1.6, "omitted-carrier-charge", "Include the charge magnitude q = 1.60 × 10⁻¹⁹ C for each charge carrier."],
  ],
  "physics.ohms-law": (p) => [
    [n(p.v) * n(p.r), "multiplied", "Current is V ÷ R."],
    [n(p.r) / n(p.v), "inverted", "I = V/R, not R/V."],
  ],
  "physics.wave-speed": (p) => [[n(p.f) / n(p.lambda), "divided", "Wave speed is frequency × wavelength."]],
  "physics.pressure": (p) => [[n(p.f) * n(p.a), "multiplied", "Pressure is force ÷ area."]],
  "physics.half-life": (p) => [
    [n(p.start) / n(p.halfLives), "divided-by-count", "Each half-life halves the amount, so halve it once per half-life."],
    [n(p.start) / 2, "one-half-life-only", "Apply the halving once for every half-life that has passed."],
  ],

  "chemistry.atom-economy": (_p, exact) => [[100 - exact, "used-waste-fraction", "Atom economy is the fraction of product mass that is useful, not the waste fraction." ]],
  "chemistry.percentage-composition": (p) => [[((n(p.mr) - n(p.elementMass)) / n(p.mr)) * 100, "used-other-element", "Use the mass of the specified element, not the remaining elements in the formula." ]],
  "chemistry.relative-formula-mass": (p) => [[formulaMassIgnoringCounts(String(p.formula)), "ignored-subscripts", "Multiply each Aᵣ by the number of atoms in the formula."]],
  "chemistry.moles-from-mass": (p, exact) => [
    [1 / exact, "inverted", "n = m ÷ Mᵣ, not Mᵣ ÷ m."],
    [n(p.mass) * (n(p.mass) / exact), "multiplied", "Divide the mass by Mᵣ to get moles."],
  ],
  "chemistry.mass-from-moles": (p, exact) => [[n(p.n) ** 2 / exact, "inverted", "m = n × Mᵣ. You divided by Mᵣ instead of multiplying."]],
  "chemistry.concentration": (p) => [
    [n(p.n) / n(p.volume), "forgot-to-convert-volume", "Convert cm³ to dm³ first (÷ 1000)."],
    [n(p.n) * (n(p.volume) / 1000), "multiplied", "Concentration is n ÷ V."],
  ],
  "chemistry.gas-volume": (p) => [
    [n(p.n) * 22.4, "wrong-molar-volume", "At room temperature and pressure use 24 dm³ mol⁻¹, as given."],
    [n(p.n) / 24, "divided", "Volume = moles × 24, not divided by it."],
  ],
  "chemistry.ph-strong-acid": (p) => [
    [Math.log10(n(p.c)), "lost-the-minus", "pH = −log₁₀[H⁺]. Keep the minus sign."],
    [n(p.c), "gave-concentration", "That is the concentration. pH is −log₁₀ of it."],
  ],
  "chemistry.percentage-yield": (p) => [
    [(n(p.theoretical) / n(p.actual)) * 100, "inverted", "% yield = actual ÷ theoretical × 100."],
    [n(p.actual) / n(p.theoretical), "forgot-times-100", "Multiply by 100 to make it a percentage."],
  ],
  "chemistry.dilution": (p) => [[(n(p.c2) * n(p.v1)) / n(p.c1), "inverted-ratio", "Use c₁V₁ = c₂V₂, so V₂ = c₁V₁ ÷ c₂."]],

  "cs.twos-complement": (p) => [[parseInt(String(p.bits), 2), "read-as-unsigned", "The most significant bit is the sign bit in two’s complement, so this is a negative value." ]],
  "cs.binary-addition": (p) => [[n(p.sum) + 1, "addition-carry-slip", "Recheck each column and carry any pair of 1s into the next column." ]],
  "cs.binary-to-denary": (p) => [[parseInt(String(p.bits).split("").reverse().join(""), 2), "reversed-bits", "The leftmost bit is worth the most (128), not the least."]],
  "cs.hex-to-denary": (p) => [[parseInt(String(p.hex)[0], 16) * 10 + parseInt(String(p.hex)[1], 16), "read-as-decimal", "Each hex digit is worth 16 times the one to its right, not 10."]],
  "cs.image-file-size": (p) => [[n(p.w) * n(p.h) * n(p.depth), "left-in-bits", "That is in bits. Divide by 8 to get bytes."]],
  "cs.sound-file-size": (p) => [[n(p.rate) * n(p.seconds) * n(p.depth), "left-in-bits", "That is in bits. Divide by 8 to get bytes."]],
  "cs.pseudocode-assignment-trace": (p) => [
    [n(p.x), "ignored-overwrite", "The second assignment replaces X. Trace the updated value, not the first calculation."],
    [n(p.a) * n(p.b), "ignored-final-addend", "Include C in the first assignment before applying the second assignment."],
  ],
  "cs.pseudocode-loop-accumulator": (p) => [
    [n(p.step) * n(p.n) * (n(p.n) - 1) / 2, "stopped-before-final-iteration", "The FOR loop includes its final counter value. Check the TO limit."],
    [n(p.n) * (n(p.n) + 1) / 2, "forgot-step-multiplier", "Each counter is multiplied by the step value before it is added to Total."],
  ],
  "cs.pseudocode-nested-loops": (p) => [
    [n(p.result) - n(p.multiplier) * n(p.outerLimit) * n(p.outerLimit), "skipped-final-inner-iteration", "The inner loop runs from 1 through Outer, including the final value. Trace every inner iteration."],
    [n(p.result) + n(p.multiplier) * n(p.outerLimit) * (n(p.outerLimit) + 1), "ran-inner-loop-one-extra-time", "The inner loop ends when Inner equals Outer. Do not include Outer + 1."],
  ],
  "cs.procedure-parameter-return": (p) => [
    [n(p.local), "ignored-return-offset", "The function returns LocalValue plus the offset. Include the final addition."],
    [n(p.input) + n(p.offset), "ignored-multiplication", "The argument is multiplied inside the function before the offset is added."],
  ],
  "cs.local-global-variable-trace": (p) => [
    [n(p.localResult), "assumed-local-overwrites-global", "The procedure's local Total is separate from the global Total. After the procedure ends, the global value is unchanged."],
    [n(p.globalStart) * 2 + n(p.increment), "used-global-inside-procedure", "The declared local Total shadows the global variable inside the procedure. Calculate using the local scope."],
  ],
  "cs.procedure-array-mutation-return": (p) => [
    [n(p.originalTotal), "ignored-array-mutation", "The procedure updates Data[Position]. Because the array parameter is updated, calculate the total using the changed element."],
    [n(p.originalTotal) + 2 * n(p.amount), "applied-update-twice", "IncreaseElement is called once. Add Amount to the selected element once, then total the updated array."],
  ],
  "cs.array-parameter-subroutine": (p) => [
    [n(p.first) + n(p.second), "forgot-first-value-doubling", "The function doubles Data[FirstIndex] before adding Data[SecondIndex]."],
    [n(p.first) * 2 + n(p.first), "reused-first-index", "Use the second index supplied to the function for the final array lookup."],
  ],
  "cs.selection-counter-trace": (p) => [
    [5 - n(p.passed), "counted-failed-scores", "Only increase Passed when Score is greater than or equal to PassMark. Scores below the threshold must not be counted."],
    [n(p.passed) + 1, "counted-boundary-twice", "Each array element is tested exactly once. Do not add an extra count for a score that meets the threshold."],
  ],
  "cs.while-loop-trace": (p) => [
    [n(p.iterations) - 1, "counted-final-failed-test-as-body", "WHILE checks its condition before entering the body. Count only executions where Value is still below the limit."],
    [n(p.iterations) + 1, "ran-after-condition-false", "Stop as soon as the condition becomes FALSE. The body does not execute again after the limit is reached or passed."],
  ],
  "cs.repeat-until-trace": (p) => [
    [n(p.iterations) - 1, "tested-condition-before-body", "REPEAT executes the body before testing UNTIL. It must run at least once."],
    [n(p.iterations) + 1, "stopped-one-iteration-late", "Test the UNTIL condition immediately after each execution. Stop as soon as it becomes TRUE."],
  ],
  "cs.array-element-update": (p) => [
    [n(p.third), "kept-old-element", "The assignment changes Values[3]. Do not report the value that was there before the statement."],
    [n(p.first), "used-first-element-only", "Evaluate the complete expression on the right-hand side of the assignment."],
    [n(p.second), "used-second-element-only", "The new element is the sum of Values[1] and Values[2], not just one of them."],
  ],
  "cs.boolean-expression-evaluation": (p, exact) => [
    [1 - exact, "reversed-boolean-result", "A Boolean result is 1 for TRUE and 0 for FALSE. Recheck NOT first, then AND, then OR."],
    [n(p.a) === 1 && n(p.b) === 0 ? 1 : 0, "stopped-before-or", "You evaluated A AND NOT B but omitted the final OR C operation."],
  ],

  "cs.linked-list-delete-node": (p) => {
    const values=String(p.values).split(",").map(Number);
    return [[values[1],"forgot-to-bypass-deleted-node","After deletion, update the first node's NEXT pointer to the third node."],[values[3],"skipped-two-nodes","The new second node is the original third node."],[values[0],"returned-head-data","The question asks for the second node after deletion, not the head node."]];
  },
  "cs.linked-list-traversal": (p) => [[n(String(p.values).split(",")[0]), "returned-head-value", "The head is the first node. Follow NEXT once to reach the second node."],[n(String(p.values).split(",")[2]), "skipped-a-node", "Move through exactly one NEXT pointer from Node1."],[n(String(p.values).split(",")[3]), "returned-tail-value", "The final node is reached only after following the second node’s NEXT pointer twice."]],
  "cs.circular-queue-wraparound": () => [
    [3, "forgot-wraparound", "When an index reaches the capacity, MOD capacity wraps it back to zero."],
    [4, "advanced-head-on-enqueue", "ENQUEUE advances tail. DEQUEUE advances head."],
    [2, "used-array-position-as-pointer", "The pointer is advanced after the operation, not left at the slot just used."],
  ],
  "cs.queue-operation-trace": (p) => {
    const initial=String(p.initial).split(",").filter(Boolean).map(Number); const operations=String(p.operations).split(",");
    const enqueues=operations.filter(x=>x.startsWith("ENQUEUE:")).length; const dequeues=operations.filter(x=>x==="DEQUEUE").length;
    return [[initial.length+enqueues,"ignored-dequeue-operations","Each DEQUEUE removes the item at the front of the queue."],[initial.length-dequeues,"ignored-enqueue-operations","Each ENQUEUE adds one item at the rear of the queue."],[initial.length+enqueues-dequeues+1,"off-by-one-queue-size","Count the initial items, add every ENQUEUE, and subtract every DEQUEUE."]];
  },
  "cs.stack-operation-trace": (p) => {
    const initial=String(p.initial).split(",").filter(Boolean).map(Number); const operations=String(p.operations).split(",");
    const pushes=operations.filter(x=>x.startsWith("PUSH:")).length; const pops=operations.filter(x=>x==="POP").length;
    return [[initial.length+pushes,"ignored-pop-operations","Each POP removes the item currently at the top of the stack."],[initial.length-pops,"ignored-push-operations","Each PUSH adds one item to the top of the stack."],[initial.length+pushes-pops+1,"off-by-one-stack-size","Count the initial items, add every PUSH, and subtract every POP."]];
  },
  "cs.bubble-sort-comparisons": (p) => [[n(p.length)-1,"counted-one-pass","This question asks for every comparison in the full implementation, not just one pass. Sum comparisons across all passes."],[n(p.length)*(n(p.length)-1),"used-constant-full-length","Each pass has fewer comparisons as the sorted section grows. Sum n−1, n−2, ..., 1."]],
  "cs.bubble-sort-first-pass": (p) => [
    [n(p.comparisons), "counted-comparisons-as-swaps", "A comparison does not always cause a swap. Count only the adjacent pairs that are out of ascending order."],
    [n(p.length), "counted-array-elements", "A pass compares adjacent pairs. Trace each pair and count only actual exchanges."],
  ],

  "cs.array-traversal-accumulator": (p) => [
    [n(p.total) - n(String(p.values).split(",").map(Number)[0]), "skipped-first-element", "The loop starts at index 1, but array index 1 is the first element in this pseudocode. Include every value exactly once."],
    [n(p.total) + n(String(p.values).split(",").map(Number)[0]), "added-first-element-twice", "Initialize Total to zero, then add each array element once during the traversal."],
  ],

  "cs.merge-sort-comparisons": (p) => [
    [n(p.comparisons) + 1, "counted-copying-as-comparison", "Copying the remaining values after one list empties does not involve further comparisons."],
    [n(p.comparisons) - 1, "missed-comparison", "Count each comparison between the first remaining values of both lists, until one list empties."],
  ],
  "cs.selection-sort-comparisons": (p) => [
    [n(p.comparisons) - 1, "missed-one-comparison", "Each pass compares the selected minimum with every remaining value. Include the final comparison on each pass."],
    [n(p.length) - 1, "counted-passes-as-comparisons", "A pass makes several comparisons. Add (n − 1) + (n − 2) + ... + 1, not just the number of passes."],
  ],
  "cs.insertion-sort-shifts": (p) => [
    [n(p.comparisons), "counted-comparisons-as-shifts", "A comparison does not always move an item. Count only the times a larger value is shifted one position to the right."],
    [n(p.length) - 1, "counted-passes-as-shifts", "There is one insertion pass per item after the first, but each pass may shift several values."],
  ],
  "cs.binary-search-comparisons": (p) => [
    [n(p.comparisons) - 1, "stopped-one-comparison-early", "A binary search only stops when the middle value equals the target. Count every comparison made."],
    [n(p.comparisons) + 1, "continued-after-match", "Stop immediately when the middle element equals the target. Do not count another comparison."],
  ],
  "cs.linear-search-comparisons": (p) => [
    [n(p.result) - 1, "off-by-one-comparisons", "Count the comparison that finds the target. If it is absent, every array element is compared."],
    [n(p.found) === 1 ? n(p.length) : n(p.length) - 1, "assumed-full-scan", "A linear search stops as soon as it finds the target. It scans the whole array only when the target is absent."],
  ],
  "physics.acceleration-from-velocity-time": (p) => [
    [n(p.final) - n(p.initial), "forgot-to-divide-by-time", "Acceleration is change in velocity divided by the time interval, not just the change in velocity."],
    [(n(p.initial) - n(p.final)) / n(p.time), "reversed-velocity-change", "Use final velocity minus initial velocity, then divide by the time interval."],
  ],
  "physics.hookes-law-spring-constant": (p) => [
    [n(p.force) * n(p.extension), "multiplied-force-by-extension", "Rearrange F = kx to make k the subject. Divide force by extension."],
    [n(p.force), "reported-force", "The spring constant is force per unit extension, not the applied force."],
  ],
  "physics.power-from-force-velocity": (p) => [
    [n(p.force) / n(p.velocity), "divided-force-by-velocity", "When force and velocity are parallel, power is Fv. Do not divide force by velocity."],
    [n(p.force) + n(p.velocity), "added-force-and-velocity", "Power is force multiplied by velocity, not their sum."],
  ],
  "physics.useful-power-efficiency": (p) => [
    [n(p.inputPower) / (n(p.efficiency) / 100), "divided-by-efficiency", "Useful output power = input power × efficiency as a decimal. Do not divide by efficiency."],
    [n(p.inputPower) * n(p.efficiency), "forgot-percentage-conversion", "Convert the percentage to a decimal by dividing by 100 before multiplying by input power."],
  ],
  "physics.efficiency-energy": (p) => [
    [n(p.input) / n(p.useful) * 100, "inverted-energy-ratio", "Efficiency uses useful output divided by total input, then multiplied by 100."],
    [n(p.useful) / n(p.input), "forgot-times-100", "Multiply the output-to-input ratio by 100 to express efficiency as a percentage."],
  ],
  "physics.energy-conservation": (p) => [
    [n(p.input) + n(p.useful), "added-useful-to-input", "The useful energy is part of the input, not additional energy. Subtract useful output from total input."],
    [n(p.useful) - n(p.input), "reversed-energy-subtraction", "Dissipated energy = total input energy − useful energy output."],
  ],
  "physics.elastic-potential-energy": (p) => [
    [n(p.stiffness) * n(p.extension) ** 2, "forgot-half-factor", "Elastic potential energy is ½kx². Include the factor of one half."],
    [0.5 * n(p.stiffness) * n(p.extension), "forgot-to-square-extension", "The extension is squared: E = ½kx², not ½kx."],
  ],
  "physics.work-done": (p) => [
    [n(p.force) + n(p.distance), "added-force-and-distance", "Work done is force multiplied by displacement in the force direction, not their sum."],
    [n(p.force) / n(p.distance), "divided-by-displacement", "Use W = F × s for a constant force parallel to the displacement."],
  ],
  "physics.impulse-trapezoidal-force-time-graph": (p) => [
    [n(p.finalForce) * n(p.duration), "used-final-force-rectangle", "The force changes throughout the interval. Use the average force, (F₁ + F₂) ÷ 2, before multiplying by time."],
    [(n(p.initialForce) + n(p.finalForce)) * n(p.duration), "forgot-average-force", "Use the average of the initial and final forces. The area under the straight-line graph is a trapezium."],
  ],
  "physics.impulse-triangular-force-time-graph": (p) => [
    [n(p.peakForce) * n(p.duration), "used-rectangle-area", "The graph is a triangle, not a rectangle. Use half × base × height for the area under the graph."],
    [0.25 * n(p.peakForce) * n(p.duration), "used-quarter-triangle-area", "Use the full base and perpendicular height of the triangle, then multiply by one half."],
  ],
  "physics.impulse-change-in-momentum": (p) => [
    [n(p.mass) * Math.abs(n(p.finalSpeed) - n(p.initialSpeed)), "subtracted-rebound-speeds", "The ball reverses direction. Use signed velocities: Δp = m(−v − u), so the magnitudes add."],
    [n(p.mass) * (n(p.initialSpeed) + n(p.finalSpeed)) + n(p.mass), "added-mass-to-impulse", "Impulse is change in momentum, mass multiplied by the change in velocity. Do not add the mass."],
  ],
  "cs.cpu-fetch-decode-execute-trace": (p) => [
    [n(p.second), "reported-final-operand", "LDA first loads the first value into ACC. ADD then adds the second value to the existing accumulator contents."],
    [n(p.first) - n(p.second), "subtracted-add-operand", "The second instruction is ADD, so add the value fetched from the second data address."],
    [n(p.first), "stopped-after-load", "That is the accumulator immediately after LDA. Continue through the second fetch-decode-execute cycle and execute ADD."],
  ],
  "cs.memory-addressable-capacity": (p) => [
    [2 ** n(p.addressBits) / 1024, "ignored-word-size", "First calculate the number of addressable locations, then multiply by the bytes stored at each location."],
    [2 ** n(p.addressBits) * n(p.wordBits) / 1024, "did-not-convert-bits-to-bytes", "The word size is given in bits. Divide by 8 to obtain bytes per location before converting to KiB."],
    [n(p.capacityKiB) * 1024, "stopped-at-bytes", "Your value is in bytes. Divide by 1024 to express the capacity in KiB."],
  ],
  "cs.logic-gates-combined-output": (p) => [
    [n(p.andTerm), "ignored-xor-branch", "Evaluate both branches. The final OR combines A AND NOT B with B XOR C."],
    [n(p.xorTerm), "ignored-and-branch", "The XOR result is only one branch. Evaluate A AND NOT B as well, then OR the two results."],
    [1 - n(p.expected), "inverted-final-output", "Recheck the final OR gate: its output is 0 only when both inputs to that gate are 0."],
  ],
  "cs.combined-array-stack-queue-trace": (p) => [
    [n(p.arrayTotal)+n(p.pushed)+n(p.dequeued), "used-pushed-stack-value", "A POP returns the most recently pushed item, so use the value removed from the stack."],
    [n(p.arrayTotal)+n(p.popped)+n(p.enqueued), "used-enqueued-queue-value", "A DEQUEUE returns the item at the front, not the newly enqueued item at the rear."],
  ],
  "cs.linked-list-insert-node": (p) => [
    [n(p.successor), "left-successor-in-place", "That is the node that used to follow the insertion point. The new node must appear before it in traversal."],
    [Number(String(p.values).split(",")[1]), "returned-previous-node", "The new node is inserted after this node, so it becomes the third node visited."],
  ],
  "physics.final-velocity-from-impulse": (p) => [
    [n(p.initial) + n(p.impulse), "added-impulse-directly", "Impulse changes momentum, not velocity directly. Divide impulse by mass before adding to initial velocity."],
    [n(p.initial) - n(p.impulse)/n(p.mass), "wrong-impulse-sign", "The impulse acts rightward. Add the change in velocity, J/m, to the initial velocity."],
  ],
  "physics.impulse-from-force-time": (p) => [
    [n(p.force) / n(p.time), "divided-force-by-time", "Impulse is force multiplied by the time interval, not force divided by time."],
    [n(p.force) + n(p.time), "added-force-and-time", "Multiply the resultant force by the time for which it acts."],
  ],
  "physics.practical-repeat-readings": (p) => [
    [n(p.spread), "used-full-range", "The estimated absolute uncertainty from repeated readings is half the range, not the full range."],
    [n(p.spread) / 4, "used-quarter-range", "Find the difference between the highest and lowest readings, then divide by two."],
  ],
  "physics.practical-percentage-uncertainty": (p) => [
    [n(p.absoluteUncertainty) * 100, "forgot-to-divide-by-measured-value", "Divide the absolute uncertainty by the measured value before multiplying by 100."],
    [(n(p.measured) / n(p.absoluteUncertainty)) * 100, "inverted-uncertainty-ratio", "Use absolute uncertainty ÷ measured value, not measured value ÷ uncertainty."],
  ],
  "physics.practical-graph-intercept": (p) => [
    [n(p.y1), "used-point-y-value", "That is the y-coordinate of one measured point, not the y-intercept. Substitute into y = mx + c."],
    [n(p.y1) + n(p.gradient) * n(p.x1), "added-gradient-term", "Rearrange y = mx + c to c = y − mx. Subtract the gradient term."],
  ],
  "physics.practical-graph-gradient": (p) => [
    [n(p.y2) - n(p.y1), "used-rise-only", "Gradient is rise divided by run. Divide the change in voltage by the change in time."],
    [n(p.dx) / n(p.gradient), "inverted-gradient", "Gradient is Δy ÷ Δx, not Δx ÷ Δy."],
  ],

  "cs.ipv4-subnet-usable-hosts": (p) => [
    [2 ** n(p.hostBits), "counted-network-and-broadcast", "The total address count includes two reserved addresses. Subtract the network and broadcast addresses to find usable hosts."],
    [2 ** (n(p.hostBits) - 1) - 2, "used-one-fewer-host-bit", "The prefix length determines the number of host bits: 32 minus the prefix. Do not remove an extra bit."],
  ],


  "cs.parity-bit-calculation": (p) => [
    [1-n(p.parityBit), "wrong-parity-bit", "Check the parity target. Even parity requires an even number of 1-bits, while odd parity requires an odd number."],
    [n(p.ones)%2, "counted-data-parity-only", "The parity bit is added to the original data. Count the existing 1-bits and choose the bit that makes the total parity correct."],
  ],
  "cs.network-transmission-time": (p) => [
    [n(p.sizeMB)/n(p.rateMbps), "forgot-bits-to-bytes-conversion", "Convert megabytes to megabits first. Each MB contains 8 Mbit under the stated decimal convention."],
    [n(p.sizeMB)*8*n(p.rateMbps), "multiplied-instead-of-divided", "Transmission time is data divided by data rate, not multiplied by it."],
  ],


  "physics.derived-absolute-uncertainty": (p) => [
    [n(p.dx) - n(p.dy), "subtracted-absolute-uncertainties", "For a sum, add the absolute uncertainties. Do not subtract one uncertainty from the other."],
    [n(p.dx), "used-only-first-uncertainty", "Include the uncertainty from both measured quantities when finding the uncertainty in their sum."],
  ],
  "physics.derived-percentage-uncertainty": (p) => [
    [n(p.dx), "used-only-first-percentage", "For a product, add the percentage uncertainties from both measured quantities."],
    [Math.abs(n(p.dx) - n(p.dy)), "subtracted-percentage-uncertainties", "For a product, add the percentage uncertainties. Do not subtract them."],
  ],
  "physics.hydrostatic-pressure": (p) => [
    [n(p.density) * n(p.depth), "omitted-gravitational-field-strength", "Hydrostatic pressure depends on density, gravitational field strength and depth: Δp = ρgΔh."],
    [9.81 * n(p.depth), "omitted-liquid-density", "Include the liquid density in Δp = ρgΔh."],
    [n(p.density) * 9.81, "omitted-depth", "Pressure increases with depth. Multiply by the vertical depth below the surface."],
  ],
  "physics.upthrust": (p) => [
    [n(p.density) * n(p.volume), "omitted-gravitational-field-strength", "Upthrust is the weight of displaced fluid: F = ρgV."],
    [9.81 * n(p.volume), "omitted-fluid-density", "Use the density of the displaced fluid as well as its volume and g."],
    [n(p.density) * 9.81, "omitted-displaced-volume", "The displaced volume is required in F = ρgV."],
  ],
  "physics.electrical-resistivity": (p) => [
    [n(p.rho) * n(p.area) / n(p.length), "inverted-length-area-ratio", "Use R = ρL/A. Length is multiplied and cross-sectional area divides."],
    [n(p.rho) * n(p.length), "omitted-cross-sectional-area", "Divide ρL by the cross-sectional area to calculate resistance."],
    [n(p.length) / n(p.area), "omitted-resistivity", "Include the material's resistivity: R = ρL/A."],
  ],
  "physics.displacement-from-velocity-time-graph": (p) => [
    [n(p.v1) * n(p.time), "used-initial-velocity-rectangle", "The velocity changes linearly. Use the trapezium area, not a rectangle at the initial velocity."],
    [n(p.v2) * n(p.time), "used-final-velocity-rectangle", "The velocity changes linearly. Use the average of the initial and final velocities."],
  ],
  "physics.velocity-from-displacement-time-graph": (p) => [
    [n(p.velocity) * 2, "doubled-graph-gradient", "Velocity is the gradient Δs/Δt. Do not double the calculated gradient."],
    [n(p.velocity) / 2, "halved-graph-gradient", "Use the full change in displacement divided by the full change in time; do not halve the gradient."],
  ],

};

export const MISTAKES: Record<string, (p: P, exact: number) => Entry[]> = { ...CORE_MISTAKES, ...JUNIOR_MISTAKES };

const MAX_MISTAKES = 4;

/** Mistakes for one built question: distinct from the right answer and from each other. */
export function mistakesFor(generatorId: string, params: P, exact: number, tolerance: number): NumericMistake[] {
  const build = MISTAKES[generatorId];
  if (!build) return [];
  const spec = { tolerance };
  const result: NumericMistake[] = [];
  for (const [value, id, hint] of build(params, exact)) {
    if (!Number.isFinite(value)) continue;
    // Too close to the right answer (inside its tolerance or the mistake's own window) to tell apart.
    if (Math.abs(value - exact) <= Math.max(tolerance + Math.abs(exact) * 1e-9, mistakeAllowance(spec, value))) continue;
    // Too close to an earlier mistake: students typing one would be diagnosed as the other.
    if (result.some((existing) => Math.abs(existing.value - value) <= Math.max(mistakeAllowance(spec, value), mistakeAllowance(spec, existing.value)))) continue;
    result.push({ value, id, hint });
    if (result.length === MAX_MISTAKES) break;
  }
  return result;
}
