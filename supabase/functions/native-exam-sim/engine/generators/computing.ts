import { exactInteger } from "../numeric.ts";
import type { QuestionGenerator } from "../types.ts";

export const computingGenerators: QuestionGenerator[] = [
  {
    id: "cs.binary-to-denary",
    subject: "Computer Science",
    topic: "Data representation",
    keywords: ["binary", "denary", "decimal", "data", "representation", "number", "systems", "bits"],
    build(rng) {
      const value = rng.int(17, 255);
      const bits = value.toString(2).padStart(8, "0");
      return {
        question: `Convert the 8-bit binary number ${bits} to denary.`,
        numeric: exactInteger(value),
        working: ["Add the place values (128, 64, 32, 16, 8, 4, 2, 1) where the bit is 1", `${bits} = ${value}`],
        marks: 1,
        params: { bits, value },
      };
    },
  },
  {
    id: "cs.hex-to-denary",
    subject: "Computer Science",
    topic: "Data representation",
    keywords: ["hexadecimal", "hex", "denary", "decimal", "data", "representation", "number", "systems"],
    build(rng) {
      const value = rng.int(32, 255);
      const hex = value.toString(16).toUpperCase().padStart(2, "0");
      return {
        question: `Convert the hexadecimal number ${hex} to denary.`,
        numeric: exactInteger(value),
        working: [`${hex[0]} × 16 + ${hex[1]} (hex digits to denary)`, `${hex} = ${value}`],
        marks: 1,
        params: { hex, value },
      };
    },
  },
  {
    id: "cs.image-file-size",
    subject: "Computer Science",
    topic: "Data representation",
    keywords: ["image", "images", "bitmap", "file", "size", "colour", "depth", "resolution", "data"],
    build(rng) {
      const w = rng.int(4, 64) * 8, h = rng.int(4, 64) * 8, depth = rng.pick([8, 16, 24] as const);
      const bytes = (w * h * depth) / 8;
      return {
        question: `A bitmap image is ${w} pixels wide and ${h} pixels high with a colour depth of ${depth} bits. Calculate the file size in bytes, ignoring any metadata.`,
        numeric: { ...exactInteger(bytes), unit: "bytes" },
        working: ["size (bits) = width × height × colour depth", `= ${w} × ${h} × ${depth} = ${w * h * depth} bits`, `÷ 8 = ${bytes} bytes`],
        marks: 2,
        params: { w, h, depth },
      };
    },
  },
  {
    id: "cs.sound-file-size",
    subject: "Computer Science",
    topic: "Data representation",
    keywords: ["sound", "audio", "file", "size", "sample", "rate", "bit", "depth", "data"],
    build(rng) {
      const rate = rng.pick([8000, 16000, 44100] as const), seconds = rng.int(2, 30) * 8, depth = rng.pick([8, 16] as const);
      const bytes = (rate * seconds * depth) / 8;
      return {
        question: `A mono sound clip is sampled at ${rate} Hz with ${depth}-bit samples and lasts ${seconds} seconds. Calculate the file size in bytes.`,
        numeric: { ...exactInteger(bytes), unit: "bytes" },
        working: ["size (bits) = sample rate × duration × bit depth", `= ${rate} × ${seconds} × ${depth}`, `÷ 8 = ${bytes} bytes`],
        marks: 2,
        params: { rate, seconds, depth },
      };
    },
  },

  {
    id: "cs.twos-complement",
    subject: "Computer Science",
    topic: "Data representation",
    keywords: ["binary", "two's complement", "twos complement", "negative", "signed", "denary", "data", "representation"],
    build(rng) {
      const magnitude = rng.int(1, 127);
      const bits = (256 - magnitude).toString(2).padStart(8, "0");
      return {
        question: `An 8-bit value uses two's complement representation. Convert ${bits} to denary.`,
        numeric: exactInteger(-magnitude),
        working: [`The most significant bit is 1, so the value is negative.`, `Invert the bits and add 1 to find the magnitude: ${magnitude}.`, `The denary value is −${magnitude}.`],
        marks: 2,
        params: { bits, magnitude },
      };
    },
  },
  {
    id: "cs.binary-addition",
    subject: "Computer Science",
    topic: "Data representation",
    keywords: ["binary", "addition", "arithmetic", "overflow", "data", "representation"],
    build(rng) {
      const a = rng.int(1, 120);
      const b = rng.int(1, 135);
      const sum = a + b;
      return {
        question: `Add the two 8-bit binary values ${a.toString(2).padStart(8, "0")} and ${b.toString(2).padStart(8, "0")}. Give the denary value of the result.`,
        numeric: exactInteger(sum),
        working: [`Convert or add the place values: ${a} + ${b}.`, `The denary result is ${sum}.`],
        marks: 2,
        params: { a, b, sum },
      };
    },
  },

  {
    id: "cs.pseudocode-assignment-trace",
    subject: "Computer Science",
    topic: "Algorithms and pseudocode",
    keywords: ["pseudocode", "algorithm", "trace", "tracing", "assignment", "variables", "arithmetic", "programming"],
    build(rng) {
      const a = rng.int(2, 9);
      const b = rng.int(2, 9);
      const c = rng.int(1, 9);
      const x = a * b + c;
      const result = x - a;
      return {
        question: `Trace this pseudocode and state the value output:\nA ← ${a}\nB ← ${b}\nC ← ${c}\nX ← A * B + C\nX ← X - A\nOUTPUT X`,
        numeric: exactInteger(result),
        working: [
          `A = ${a}, B = ${b}, C = ${c}`,
          `First assignment: X = ${a} × ${b} + ${c} = ${x}`,
          `Second assignment overwrites X: X = ${x} − ${a} = ${result}`,
          `OUTPUT displays ${result}.`,
        ],
        marks: 2,
        params: { a, b, c, x, result },
      };
    },
  },
  {
    id: "cs.pseudocode-loop-accumulator",
    subject: "Computer Science",
    topic: "Algorithms and pseudocode",
    keywords: ["pseudocode", "algorithm", "trace", "tracing", "loop", "iteration", "for", "total", "accumulator", "programming"],
    build(rng) {
      const n = rng.int(3, 8);
      const step = rng.int(2, 6);
      const result = step * n * (n + 1) / 2;
      return {
        question: `A program executes:\nTotal ← 0\nFOR Counter ← 1 TO ${n}\n    Total ← Total + Counter * ${step}\nNEXT Counter\nOUTPUT Total\n\nState the value output.`,
        numeric: exactInteger(result),
        working: [
          `The loop runs ${n} times, with Counter taking values 1 to ${n}.`,
          `Total adds ${step} × (1 + 2 + ... + ${n}).`,
          `1 + 2 + ... + ${n} = ${n} × (${n} + 1) ÷ 2 = ${n * (n + 1) / 2}.`,
          `Total = ${step} × ${n * (n + 1) / 2} = ${result}.`,
        ],
        marks: 2,
        params: { n, step, result },
      };
    },
  },
  {
    id: "cs.pseudocode-nested-loops",
    subject: "Computer Science",
    topic: "Algorithms and pseudocode",
    keywords: ["pseudocode", "nested loop", "nested loops", "trace table", "iteration", "for", "algorithm", "loop"],
    build(rng) {
      const outerLimit = rng.int(2, 5);
      const multiplier = rng.int(2, 4);
      let total = 0;
      const trace: string[] = ["Total ← 0"];
      for (let outer = 1; outer <= outerLimit; outer++) {
        let rowTotal = 0;
        for (let inner = 1; inner <= outer; inner++) {
          const value = outer * inner * multiplier;
          rowTotal += value;
          trace.push(`Outer = ${outer}, Inner = ${inner}: add ${outer} × ${inner} × ${multiplier} = ${value}`);
        }
        total += rowTotal;
        trace.push(`After outer iteration ${outer}, row total = ${rowTotal}; running Total = ${total}`);
      }
      return {
        question: `A program executes the following pseudocode:\nTotal ← 0\nFOR Outer ← 1 TO ${outerLimit}\n    FOR Inner ← 1 TO Outer\n        Total ← Total + Outer * Inner * ${multiplier}\n    NEXT Inner\nNEXT Outer\nOUTPUT Total\n\nState the value output.`,
        numeric: exactInteger(total),
        working: [...trace, `The inner loop runs Outer times on each outer iteration. The final output is ${total}.`],
        marks: 4,
        params: { outerLimit, multiplier, result: total },
      };
    },
  },
  {
    id: "cs.procedure-parameter-return",
    subject: "Computer Science",
    topic: "Algorithms and pseudocode",
    keywords: ["procedure", "function", "parameter", "argument", "return", "subroutine", "pseudocode"],
    build(rng) {
      const input = rng.int(3, 12);
      const multiplier = rng.int(2, 5);
      const offset = rng.int(1, 9);
      const local = input * multiplier;
      const result = local + offset;
      return {
        question: `A program contains this function:\nFUNCTION Transform(Value : INTEGER) RETURNS INTEGER\n    LocalValue ← Value * ${multiplier}\n    RETURN LocalValue + ${offset}\nENDFUNCTION\n\nThe main program executes:\nAnswer ← Transform(${input})\nOUTPUT Answer\n\nWhat value is output?`,
        numeric: exactInteger(result),
        working: [
          `The argument ${input} is passed to the parameter Value.`,
          `LocalValue = ${input} × ${multiplier} = ${local}.`,
          `The function returns LocalValue + ${offset} = ${result}.`,
          `Answer receives the returned value, so OUTPUT displays ${result}.`,
        ],
        marks: 3,
        params: { input, multiplier, offset, local, result },
      };
    },
  },
  {
    id: "cs.local-global-variable-trace",
    subject: "Computer Science",
    topic: "Algorithms and pseudocode",
    keywords: ["local variable", "global variable", "scope", "procedure", "function", "pseudocode", "trace"],
    build(rng) {
      const globalStart = rng.int(8, 20);
      const argument = rng.int(3, 9);
      const increment = rng.int(2, 6);
      const localResult = argument * 2 + increment;
      const result = globalStart;
      return {
        question: `A program uses a global variable and a local variable:\nGLOBAL Total ← ${globalStart}\n\nPROCEDURE Update(Value)\n    DECLARE Total : INTEGER\n    Total ← Value * 2 + ${increment}\n    OUTPUT Total\nENDPROCEDURE\n\nCALL Update(${argument})\nOUTPUT Total\n\nWhat value is output by the main program after the procedure finishes?`,
        numeric: exactInteger(result),
        working: [
          `Inside Update, the local Total is calculated as ${argument} × 2 + ${increment} = ${localResult}.`,
          "The local Total exists only inside the procedure and does not overwrite the global Total.",
          `The procedure outputs ${localResult}; after it finishes, the global Total is still ${globalStart}.`,
          `The main program outputs the unchanged global value ${globalStart}.`,
        ],
        marks: 4,
        params: { globalStart, argument, increment, localResult, result },
      };
    },
  },
  {
    id: "cs.procedure-array-mutation-return",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["procedure", "array", "parameter", "mutation", "return", "function", "subroutine", "pseudocode"],
    build(rng) {
      const values = [rng.int(2, 8), rng.int(3, 9), rng.int(4, 10), rng.int(5, 11)];
      const position = rng.int(1, 4);
      const amount = rng.int(2, 6);
      const updated = [...values];
      updated[position - 1] += amount;
      const result = updated.reduce((sum, value) => sum + value, 0);
      return {
        question: `A procedure receives an array parameter. Changes made to Data are retained by the calling program.\nPROCEDURE IncreaseElement(Data : ARRAY[1:4] OF INTEGER, Position : INTEGER, Amount : INTEGER)\n    Data[Position] ← Data[Position] + Amount\nENDPROCEDURE\n\nFUNCTION ArrayTotal(Data : ARRAY[1:4] OF INTEGER) RETURNS INTEGER\n    Total ← 0\n    FOR Index ← 1 TO 4\n        Total ← Total + Data[Index]\n    NEXT Index\n    RETURN Total\nENDFUNCTION\n\nThe main program executes:\nData ← [${values.join(", ")}]\nCALL IncreaseElement(Data, ${position}, ${amount})\nOUTPUT ArrayTotal(Data)\n\nWhat value is output?`,
        numeric: exactInteger(result),
        working: [
          `The procedure changes Data[${position}] from ${values[position - 1]} to ${updated[position - 1]} by adding ${amount}.`,
          `The updated array is [${updated.join(", ")}]. The change remains visible to the calling program.`,
          `ArrayTotal adds all four updated elements: ${updated.join(" + ")} = ${result}.`,
        ],
        marks: 3,
        params: { values: values.join(","), position, amount, originalValue: values[position - 1], updatedValue: updated[position - 1], originalTotal: values.reduce((sum, value) => sum + value, 0), result },
      };
    },
  },
  {
    id: "cs.array-parameter-subroutine",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["array", "parameter", "function", "procedure", "subroutine", "pseudocode", "index"],
    build(rng) {
      const values = [rng.int(2, 9), rng.int(3, 10), rng.int(4, 11), rng.int(5, 12)];
      const firstIndex = rng.int(1, 2);
      const secondIndex = rng.int(3, 4);
      const first = values[firstIndex - 1];
      const second = values[secondIndex - 1];
      const result = first * 2 + second;
      return {
        question: `An array Data is passed as a parameter to this function:\nFUNCTION Calculate(Data : ARRAY[1:4] OF INTEGER, FirstIndex : INTEGER, SecondIndex : INTEGER) RETURNS INTEGER\n    RETURN Data[FirstIndex] * 2 + Data[SecondIndex]\nENDFUNCTION\n\nData contains [${values.join(", ")}]. The program calls Calculate(Data, ${firstIndex}, ${secondIndex}).\n\nState the value returned.`,
        numeric: exactInteger(result),
        working: [
          `FirstIndex = ${firstIndex}, so Data[FirstIndex] = ${first}.`,
          `SecondIndex = ${secondIndex}, so Data[SecondIndex] = ${second}.`,
          `The function returns ${first} × 2 + ${second} = ${result}.`,
        ],
        marks: 3,
        params: { values: values.join(","), firstIndex, secondIndex, first, second, result },
      };
    },
  },
  {
    id: "cs.selection-counter-trace",
    subject: "Computer Science",
    topic: "Algorithms and pseudocode",
    keywords: ["selection", "iteration", "if", "else", "counter", "trace table", "pseudocode", "condition"],
    build(rng) {
      const passMark = rng.int(50, 70);
      const scores = [passMark - 8, passMark + 5, passMark - 3, passMark + 12, passMark + 1];
      let passed = 0;
      const trace = scores.map((score, index) => {
        const qualifies = score >= passMark;
        if (qualifies) passed++;
        return "Index " + (index + 1) + ": Score = " + score + "; " + score + " >= " + passMark + " is " + (qualifies ? "TRUE, Passed increases to " + passed : "FALSE, Passed remains " + passed) + ".";
      });
      return {
        question: "A program counts how many students achieve the pass mark.\nPassed ← 0\nPassMark ← " + passMark + "\nScores ← [" + scores.join(", ") + "]\nFOR Index ← 1 TO 5\n    IF Scores[Index] >= PassMark THEN\n        Passed ← Passed + 1\n    ELSE\n        Passed ← Passed\n    ENDIF\nNEXT Index\nOUTPUT Passed\n\nComplete a trace of the IF condition for each array element. State the final value output.",
        numeric: exactInteger(passed),
        working: [...trace, "The condition is TRUE for " + passed + " score(s), so the final value of Passed is " + passed + "."],
        marks: 3,
        params: { scores: scores.join(","), passMark, passed },
      };
    },
  },
  {
    id: "cs.while-loop-trace",
    subject: "Computer Science",
    topic: "Algorithms and pseudocode",
    keywords: ["while", "loop", "iteration", "trace", "pseudocode", "condition", "counter"],
    build(rng) {
      const start = rng.int(1, 4);
      const increment = rng.int(2, 5);
      const limit = start + increment * rng.int(2, 5);
      let value = start;
      let iterations = 0;
      const trace: string[] = [`Initial Value = ${start}; loop condition is Value < ${limit}.`];
      while (value < limit) {
        iterations++;
        const before = value;
        value += increment;
        trace.push(`Iteration ${iterations}: ${before} + ${increment} = ${value}; condition ${value} < ${limit} is ${value < limit ? "TRUE, repeat" : "FALSE, stop"}.`);
      }
      return {
        question: `A program executes:\nValue ← ${start}\nWHILE Value < ${limit} DO\n    Value ← Value + ${increment}\nENDWHILE\nOUTPUT Value\n\nHow many times does the loop body execute?`,
        numeric: exactInteger(iterations),
        working: [...trace, `The condition is tested before each iteration. The body executes ${iterations} time(s).`],
        marks: 2,
        params: { start, increment, limit, finalValue: value, iterations },
      };
    },
  },
  {
    id: "cs.repeat-until-trace",
    subject: "Computer Science",
    topic: "Algorithms and pseudocode",
    keywords: ["repeat", "until", "loop", "iteration", "trace", "pseudocode", "condition"],
    build(rng) {
      const start = rng.int(1, 4);
      const increment = rng.int(2, 5);
      const limit = start + increment * rng.int(2, 5) - rng.int(0, 1);
      let value = start;
      let iterations = 0;
      const trace: string[] = [];
      do {
        iterations++;
        trace.push(`Iteration ${iterations}: Value starts at ${value}.`);
        value += increment;
        trace.push(`Value ← Value + ${increment} gives ${value}. Test Value >= ${limit}: ${value >= limit ? "TRUE, stop" : "FALSE, repeat"}.`);
      } while (value < limit);
      return {
        question: `A program executes:\nValue ← ${start}\nREPEAT\n    Value ← Value + ${increment}\nUNTIL Value >= ${limit}\nOUTPUT Value\n\nHow many times does the loop body execute?`,
        numeric: exactInteger(iterations),
        working: [...trace, `The condition is tested after the body. The loop executes ${iterations} time(s).`],
        marks: 2,
        params: { start, increment, limit, finalValue: value, iterations },
      };
    },
  },
  {
    id: "cs.array-element-update",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["array", "arrays", "index", "indexing", "element", "data", "structure", "pseudocode", "assignment"],
    build(rng) {
      const first = rng.int(2, 20);
      const second = rng.int(2, 20);
      const third = rng.int(2, 20);
      const result = first + second;
      return {
        question: `An array uses indexes starting at 1. Its values are:\nValues[1] = ${first}\nValues[2] = ${second}\nValues[3] = ${third}\n\nThe statement Values[3] ← Values[1] + Values[2] is executed. State the new value of Values[3].`,
        numeric: exactInteger(result),
        working: [
          `The right-hand side is evaluated first: Values[1] + Values[2] = ${first} + ${second} = ${result}.`,
          `The result overwrites the old value at index 3 (${third}).`,
          `The new value of Values[3] is ${result}.`,
        ],
        marks: 2,
        params: { first, second, third, result },
      };
    },
  },
  {
    id: "cs.boolean-expression-evaluation",
    subject: "Computer Science",
    topic: "Boolean logic",
    keywords: ["boolean", "logic", "logical", "operators", "and", "or", "not", "truth table", "expression"],
    build(rng) {
      const a = rng.int(0, 1);
      const b = rng.int(0, 1);
      const c = rng.int(0, 1);
      const result = (a === 1 && b === 0) || c === 1 ? 1 : 0;
      return {
        question: `A = ${a}, B = ${b}, C = ${c}. Evaluate the Boolean expression (A AND NOT B) OR C. Give 1 for TRUE or 0 for FALSE.`,
        numeric: exactInteger(result),
        working: [
          `NOT B = ${b === 0 ? 1 : 0}.`,
          `A AND NOT B = ${a === 1 && b === 0 ? 1 : 0}.`,
          `(A AND NOT B) OR C = ${result}.`,
        ],
        marks: 2,
        params: { a, b, c, result },
      };
    },
  },
  {
    id: "cs.linear-search-comparisons",
    subject: "Computer Science",
    topic: "Searching algorithms",
    keywords: ["linear", "search", "searching", "algorithm", "array", "comparison", "comparisons", "trace"],
    build(rng) {
      const length = rng.int(5, 9);
      const values = rng.shuffle(Array.from({ length: 12 }, (_, index) => (index + 1) * 3)).slice(0, length);
      const found = rng.int(0, 1) === 1;
      const target = found ? values[rng.int(0, length - 1)] : 100 + rng.int(1, 20);
      const result = found ? values.indexOf(target) + 1 : length;
      return {
        question: `A linear search checks this array from left to right: [${values.join(", ")}]. The target is ${target}. How many comparisons are made before the algorithm finds the target, or confirms it is absent?`,
        numeric: exactInteger(result),
        working: [
          `Compare the target (${target}) with each value in order, stopping at the first match.`,
          found
            ? `The target is at position ${result}, so ${result} comparison(s) are made.`
            : `The target is absent, so every one of the ${length} elements is checked.`,
        ],
        marks: 2,
        params: { values: values.join(","), target, found: found ? 1 : 0, length, result },
      };
    },
  },
  {
    id: "cs.bubble-sort-first-pass",
    subject: "Computer Science",
    topic: "Sorting algorithms",
    keywords: ["bubble", "sort", "sorting", "algorithm", "pass", "swap", "swaps", "comparison", "comparisons"],
    build(rng) {
      const length = rng.int(5, 8);
      const values = rng.shuffle(Array.from({ length: 10 }, (_, index) => (index + 1) * 4)).slice(0, length);
      const working = [...values];
      const trace: string[] = [];
      let swaps = 0;
      for (let index = 0; index < working.length - 1; index++) {
        const left = working[index];
        const right = working[index + 1];
        if (left > right) {
          working[index] = right;
          working[index + 1] = left;
          swaps++;
          trace.push(`Compare ${left} and ${right}: swap → [${working.join(", ")}]`);
        } else {
          trace.push(`Compare ${left} and ${right}: no swap`);
        }
      }
      return {
        question: `A bubble sort arranges values into ascending order. The algorithm makes one complete left-to-right pass, comparing adjacent values and swapping them only when the left value is greater.\n\nStarting array: [${values.join(", ")}]\n\nHow many swaps are made during this first pass?`,
        numeric: exactInteger(swaps),
        working: [...trace, `Total swaps in the first pass = ${swaps}.`],
        marks: 2,
        params: { values: values.join(","), swaps, comparisons: length - 1, length },
      };
    },
  },
  {
    id: "cs.binary-search-comparisons",
    subject: "Computer Science",
    topic: "Searching algorithms",
    keywords: ["binary", "search", "searching", "algorithm", "array", "comparison", "comparisons", "trace", "sorted"],
    build(rng) {
      const length = rng.int(7, 11);
      const values = Array.from({ length }, (_, index) => (index + 1) * 5);
      const targetIndex = rng.int(0, length - 1);
      const target = values[targetIndex];
      let low = 0;
      let high = values.length - 1;
      let comparisons = 0;
      const trace: string[] = [];
      while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        comparisons++;
        trace.push(`Compare target ${target} with middle value ${values[middle]} at index ${middle}.`);
        if (values[middle] === target) break;
        if (values[middle] < target) low = middle + 1;
        else high = middle - 1;
      }
      return {
        question: `A binary search is used on this ascending array: [${values.join(", ")}]. The target is ${target}. How many comparisons are made before the target is found?`,
        numeric: exactInteger(comparisons),
        working: [...trace, `The target is found after ${comparisons} comparison(s).`],
        marks: 2,
        params: { values: values.join(","), target, targetIndex, comparisons, length },
      };
    },
  },
  {
    id: "cs.merge-sort-comparisons",
    subject: "Computer Science",
    topic: "Sorting algorithms",
    keywords: ["merge", "sort", "sorting", "algorithm", "comparison", "comparisons", "trace"],
    build(rng) {
      const values = rng.shuffle(Array.from({ length: 8 }, (_, index) => (index + 2) * 4)).slice(0, 6);
      let comparisons = 0;
      const trace: string[] = [];
      const mergeSort = (items: number[]): number[] => {
        if (items.length <= 1) return items;
        const middle = Math.floor(items.length / 2);
        const left = mergeSort(items.slice(0, middle));
        const right = mergeSort(items.slice(middle));
        const merged: number[] = [];
        let i = 0, j = 0;
        while (i < left.length && j < right.length) {
          comparisons++;
          if (left[i] <= right[j]) merged.push(left[i++]);
          else merged.push(right[j++]);
        }
        merged.push(...left.slice(i), ...right.slice(j));
        trace.push(`Merge [${left.join(", ")}] and [${right.join(", ")}] -> [${merged.join(", ")}]`);
        return merged;
      };
      const sorted = mergeSort(values);
      return {
        question: `Merge sort recursively divides an array, then merges the sorted sub-arrays. Starting values: [${values.join(", ")}]. During merging, compare the first remaining values of the two lists and copy the smaller one; when one list is empty, copy the remainder without further comparisons. How many value comparisons are made?`,
        numeric: exactInteger(comparisons),
        working: [...trace, `Sorted array: [${sorted.join(", ")}]. Total merge comparisons: ${comparisons}.`],
        marks: 2,
        params: { values: values.join(","), comparisons, sorted: sorted.join(",") },
      };
    },
  },
  {
    id: "cs.selection-sort-comparisons",
    subject: "Computer Science",
    topic: "Sorting algorithms",
    keywords: ["selection", "sort", "sorting", "algorithm", "pass", "comparison", "comparisons", "trace"],
    build(rng) {
      const length = rng.int(5, 8);
      const values = rng.shuffle(Array.from({ length: 10 }, (_, index) => (index + 1) * 5)).slice(0, length);
      const working = [...values];
      const trace: string[] = [];
      let comparisons = 0;
      let swaps = 0;
      for (let start = 0; start < working.length - 1; start++) {
        let minimum = start;
        for (let index = start + 1; index < working.length; index++) {
          comparisons++;
          if (working[index] < working[minimum]) minimum = index;
        }
        if (minimum !== start) {
          [working[start], working[minimum]] = [working[minimum], working[start]];
          swaps++;
        }
        trace.push(`Pass ${start + 1}: smallest remaining value is ${working[start]}; array = [${working.join(", ")}]`);
      }
      return {
        question: `A selection sort arranges values into ascending order. Starting array: [${values.join(", ")}]. On each pass, it scans the unsorted section to find its smallest value, then places that value at the start of the section. How many value-to-value comparisons are made during the complete sort?`,
        numeric: exactInteger(comparisons),
        working: [...trace, `There are ${length - 1} passes. The comparisons are ${length - 1} + ${length - 2} + ... + 1 = ${comparisons}.`, `The number of swaps (${swaps}) is not the number of comparisons.`],
        marks: 2,
        params: { values: values.join(","), comparisons, swaps, length },
      };
    },
  },
  {
    id: "cs.insertion-sort-shifts",
    subject: "Computer Science",
    topic: "Sorting algorithms",
    keywords: ["insertion", "sort", "sorting", "algorithm", "pass", "shift", "shifts", "comparison", "comparisons", "trace"],
    build(rng) {
      const length = rng.int(5, 8);
      const values = rng.shuffle(Array.from({ length: 10 }, (_, index) => (index + 1) * 3)).slice(0, length);
      const working = [...values];
      const trace: string[] = [];
      let shifts = 0;
      let comparisons = 0;
      for (let index = 1; index < working.length; index++) {
        const key = working[index];
        let position = index - 1;
        while (position >= 0) {
          comparisons++;
          if (working[position] <= key) break;
          working[position + 1] = working[position];
          position--;
          shifts++;
        }
        working[position + 1] = key;
        trace.push(`Insert ${key}: [${working.join(", ")}]`);
      }
      return {
        question: `An insertion sort arranges values into ascending order. Starting array: [${values.join(", ")}]. The algorithm inserts each next value into the correct position in the sorted left-hand section, shifting larger values one place to the right. How many shifts are made during the complete sort?`,
        numeric: exactInteger(shifts),
        working: [...trace, `Total shifts = ${shifts}.`],
        marks: 2,
        params: { values: values.join(","), shifts, comparisons, length },
      };
    },
  },

  {
    id: "cs.array-traversal-accumulator",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["array", "traversal", "loop", "trace", "accumulator", "total", "iteration", "pseudocode"],
    build(rng) {
      const values = Array.from({ length: 6 }, () => rng.int(1, 12));
      const total = values.reduce((sum, value) => sum + value, 0);
      const trace = values.map((value, index) => `Iteration ${index + 1}: Total ← ${index === 0 ? 0 : values.slice(0, index).reduce((s, v) => s + v, 0)} + ${value} = ${values.slice(0, index + 1).reduce((s, v) => s + v, 0)}.`);
      return {
        question: `An array Values contains [${values.join(", ")}]. Trace this pseudocode:\nTotal ← 0\nFOR Index ← 1 TO 6\n  Total ← Total + Values[Index]\nENDFOR\n\nState the final value of Total.`,
        numeric: exactInteger(total),
        working: [...trace, `Final Total = ${total}.`],
        marks: 2,
        params: { values: values.join(","), total, length: values.length },
      };
    },
  },

  {
    id: "cs.bubble-sort-comparisons",
    subject: "Computer Science", topic: "Sorting algorithms",
    keywords: ["bubble sort", "bubble", "sorting", "comparisons", "passes", "algorithm", "trace"],
    build(rng) {
      const length = rng.int(5, 8);
      const values = rng.shuffle(Array.from({ length: 12 }, (_, i) => (i + 1) * 2)).slice(0, length);
      const working = [...values]; let comparisons = 0; let swaps = 0; const trace: string[] = [];
      for (let pass = 0; pass < length - 1; pass++) { for (let i = 0; i < length - pass - 1; i++) { comparisons++; if (working[i] > working[i + 1]) { [working[i], working[i + 1]] = [working[i + 1], working[i]]; swaps++; } } trace.push(`Pass ${pass + 1}: [${working.join(", ")}]`); }
      const expectedComparisons = length * (length - 1) / 2;
      return { question: `Bubble sort arranges values in ascending order by comparing adjacent pairs and swapping when necessary. Starting array: [${values.join(", ")}]. How many comparisons are made by a complete bubble-sort implementation that always performs all passes, even if the array becomes sorted early?`, numeric: exactInteger(expectedComparisons), working: [...trace, `For a full-pass implementation, comparisons = ${length - 1} + ${length - 2} + ... + 1 = ${expectedComparisons}. The trace shows the array after each pass.`], marks: 2, params: { values: values.join(","), length, comparisons: expectedComparisons, swaps } };
    },
  },

  {
    id: "cs.stack-operation-trace",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["stack", "push", "pop", "lifo", "data structure", "trace", "top", "overflow", "underflow"],
    build(rng) {
      const stack = [rng.int(10, 19), rng.int(20, 29)];
      const operations: Array<{ type: "PUSH" | "POP"; value?: number }> = [];
      const trace: string[] = [`Initial stack (bottom → top): [${stack.join(", ")}]`];
      for (let i = 0; i < 8; i++) {
        const push = stack.length === 0 || (stack.length < 6 && rng.int(0, 1) === 1);
        if (push) {
          const value = rng.int(30, 99);
          stack.push(value); operations.push({ type: "PUSH", value });
          trace.push(`PUSH ${value}: [${stack.join(", ")}]`);
        } else {
          const removed = stack.pop()!;
          operations.push({ type: "POP" });
          trace.push(`POP removes ${removed}: [${stack.join(", ")}]`);
        }
      }
      const expected = stack.length;
      const operationText = operations.map((op, i) => `${i + 1}. ${op.type}${op.value === undefined ? "" : ` ${op.value}`}`).join("\n");
      return {
        question: `A stack initially contains [${trace[0].match(/\[(.*)\]/)?.[1] ?? ""}] with the rightmost item at the top. Trace these operations in order:\n${operationText}\n\nHow many items remain in the stack?`,
        numeric: exactInteger(expected),
        working: [...trace, `The stack uses LIFO: the last item pushed is the first item popped.`, `There are ${expected} item(s) remaining.`],
        marks: 3,
        params: { initial: trace[0].match(/\[(.*)\]/)?.[1] ?? "", operations: operations.map(op => op.type + (op.value === undefined ? "" : `:${op.value}`)).join(","), finalSize: expected },
      };
    },
  },

  {
    id: "cs.queue-operation-trace",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["queue", "enqueue", "dequeue", "fifo", "data structure", "trace", "front", "rear"],
    build(rng) {
      const queue = [rng.int(10, 19), rng.int(20, 29)];
      const initial = [...queue];
      const operations: string[] = [];
      const trace: string[] = [`Initial queue (front → rear): [${queue.join(", ")}]`];
      for (let i = 0; i < 8; i++) {
        const enqueue = queue.length === 0 || (queue.length < 6 && rng.int(0, 1) === 1);
        if (enqueue) {
          const value = rng.int(30, 99);
          queue.push(value); operations.push(`ENQUEUE:${value}`);
          trace.push(`ENQUEUE ${value}: [${queue.join(", ")}]`);
        } else {
          const removed = queue.shift()!;
          operations.push("DEQUEUE");
          trace.push(`DEQUEUE removes ${removed}: [${queue.join(", ")}]`);
        }
      }
      const expected = queue.length;
      const operationText = operations.map((op, i) => `${i + 1}. ${op.replace(":", " ")}`).join("\n");
      return {
        question: `A queue initially contains [${initial.join(", ")}], with the leftmost item at the front. Trace these operations in order:\n${operationText}\n\nHow many items remain in the queue?`,
        numeric: exactInteger(expected),
        working: [...trace, "A queue uses FIFO: the first item added is the first item removed.", `There are ${expected} item(s) remaining.`],
        marks: 3,
        params: { initial: initial.join(","), operations: operations.join(","), finalSize: expected },
      };
    },
  },

  {
    id: "cs.circular-queue-wraparound",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["circular queue", "queue", "wraparound", "head", "tail", "pointer", "array"],
    build() {
      const capacity = 5;
      const buffer = ["C", "", "", "A", "B"];
      let head = 3; let tail = 1; let count = 3;
      const trace = [`Capacity = 5. Initial array: [${buffer.map(v => v || "_").join(", ")}]`, `Initial head = ${head}, tail = ${tail}, count = ${count}`];
      const operations = [
        { type: "ENQUEUE", value: "X" }, { type: "DEQUEUE" },
        { type: "ENQUEUE", value: "Y" }, { type: "DEQUEUE" },
        { type: "ENQUEUE", value: "Z" },
      ];
      for (const [index, op] of operations.entries()) {
        if (op.type === "ENQUEUE") {
          buffer[tail] = op.value!;
          trace.push(`ENQUEUE ${op.value!} at index ${tail}`);
          tail = (tail + 1) % capacity; count++;
        } else {
          const removed = buffer[head]; buffer[head] = "";
          trace.push(`DEQUEUE ${removed} from index ${head}`);
          head = (head + 1) % capacity; count--;
        }
        trace.push(`Array: [${buffer.map(v => v || "_").join(", ")}], head = ${head}, tail = ${tail}, count = ${count}`);
      }
      return {
        question: `A circular queue has capacity 5. The array is indexed 0 to 4. Initially its array is [C, _, _, A, B], head = 3, tail = 1 and count = 3. The head points to the next item to remove; the tail points to the next free position. After each ENQUEUE, advance tail using (tail + 1) MOD 5. After each DEQUEUE, advance head in the same way. Trace: ENQUEUE X, DEQUEUE, ENQUEUE Y, DEQUEUE, ENQUEUE Z. What is the final value of head?`,
        numeric: exactInteger(head),
        working: [...trace, "Circular queues wrap an index to 0 after index 4. Both pointers advance modulo the capacity."],
        marks: 4,
        params: { capacity, initial: "C,,,A,B", operations: "ENQUEUE:X,DEQUEUE,ENQUEUE:Y,DEQUEUE,ENQUEUE:Z", finalHead: head },
      };
    },
  },

  {
    id: "cs.linked-list-traversal",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["linked list", "traversal", "node", "next pointer", "null", "data structure"],
    build(rng) {
      const values = [rng.int(2, 9), rng.int(10, 19), rng.int(20, 29), rng.int(30, 39)];
      const target = values[1];
      const nodes = values.map((value, index) => `Node${index + 1}(${value})`);
      const trace = nodes.map((node, index) => `Visit ${node}; follow NEXT to ${index === nodes.length - 1 ? "NULL" : nodes[index + 1]}.`);
      return {
        question: `A singly linked list is:${values.map((value, index) => `\nNode${index + 1}: DATA = ${value}, NEXT = ${index === values.length - 1 ? "NULL" : `Node${index + 2}`}`).join("")}\n\nTraversal starts at Node1 and follows NEXT until NULL. What is the DATA value in the second node visited?`,
        numeric: exactInteger(target),
        working: ["Start at the head, Node1.", ...trace, `The second node visited is Node2, whose DATA value is ${target}.`],
        marks: 2,
        params: { values: values.join(","), target, visitedIndex: 2 },
      };
    },
  },

  {
    id: "cs.linked-list-delete-node",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["linked list", "delete node", "pointer update", "next pointer", "null", "data structure"],
    build(rng) {
      const values = [rng.int(2, 9), rng.int(10, 19), rng.int(20, 29), rng.int(30, 39)];
      const target = values[2];
      const trace = [
        `Initial list: ${values.join(" → ")} → NULL`,
        `To delete the second node (DATA = ${values[1]}), update the first node's NEXT pointer to the third node.`,
        `The first node now points directly to DATA = ${values[2]}.`,
        `Updated list: ${values[0]} → ${values[2]} → ${values[3]} → NULL`,
      ];
      return {
        question: `A singly linked list contains four nodes in this order: ${values.join(", ")}. Each node stores DATA and a NEXT pointer. The head points to the first node. The second node is deleted by setting the first node's NEXT pointer to the third node. What DATA value is now stored in the second node visited during traversal?`,
        numeric: exactInteger(target),
        working: trace,
        marks: 3,
        params: { values: values.join(","), deleted: values[1], expected: target, visitedIndex: 2 },
      };
    },
  },

  {
    id: "cs.linked-list-insert-node",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["linked list", "insert node", "pointer update", "next pointer", "traversal", "data structure"],
    build(rng) {
      const values = [rng.int(2, 9), rng.int(10, 19), rng.int(20, 29), rng.int(30, 39)];
      const inserted = rng.int(50, 89);
      const updated = [values[0], values[1], inserted, values[2], values[3]];
      return {
        question: `A singly linked list contains nodes with DATA values ${values.join(", ")} in that order. A new node with DATA = ${inserted} is inserted immediately after the node containing ${values[1]}. The NEXT pointer of the new node is set to the former successor, and the preceding node's NEXT pointer is updated to the new node. What DATA value is stored in the third node visited from the head after insertion?`,
        numeric: exactInteger(inserted),
        working: [
          `Find the node containing ${values[1]}.`,
          `Set the new node's NEXT pointer to the node that previously followed ${values[1]} (DATA = ${values[2]}).`,
          `Update the node containing ${values[1]} so its NEXT pointer refers to the new node.`,
          `The updated traversal is ${updated.join(" → ")} → NULL.`,
          `The third node visited contains DATA = ${inserted}.`,
        ],
        marks: 3,
        params: { values: values.join(","), inserted, expected: inserted, successor: values[2] },
      };
    },
  },


  {
    id: "cs.cpu-fetch-decode-execute-trace",
    subject: "Computer Science",
    topic: "Processor fundamentals",
    keywords: ["CPU", "fetch decode execute", "program counter", "PC", "MAR", "MDR", "CIR", "accumulator", "registers", "processor"],
    build(rng) {
      const first = rng.int(12, 48);
      const second = rng.int(5, 24);
      const result = first + second;
      const firstAddress = 300;
      const secondAddress = 301;
      return {
        question: `A simple accumulator-based CPU uses the fetch-decode-execute cycle. Each instruction occupies one memory address. The PC initially contains 100.\n\nMemory contains these instructions:\nAddress 100: LDA ${firstAddress}\nAddress 101: ADD ${secondAddress}\n\nData memory contains:\nAddress ${firstAddress}: ${first}\nAddress ${secondAddress}: ${second}\n\nLDA loads the value at its operand address into the accumulator. ADD adds the value at its operand address to the accumulator. The PC increases by 1 after each instruction is fetched. What is the final value in the accumulator after both instructions have executed?`,
        numeric: exactInteger(result),
        working: [
          "First fetch: MAR ← PC = 100; the instruction is transferred through MDR to CIR; PC becomes 101.",
          `Decode and execute LDA ${firstAddress}: MAR ← ${firstAddress}; MDR ← memory[${firstAddress}] = ${first}; ACC ← MDR = ${first}.`,
          "Second fetch: MAR ← PC = 101; the instruction is transferred through MDR to CIR; PC becomes 102.",
          `Decode and execute ADD ${secondAddress}: MAR ← ${secondAddress}; MDR ← memory[${secondAddress}] = ${second}; ACC ← ACC + MDR = ${first} + ${second} = ${result}.`,
          `Final accumulator value = ${result}.`,
        ],
        marks: 5,
        params: { first, second, firstAddress, secondAddress, initialPC: 100, finalPC: 102, accumulatorAfterLoad: first, expected: result },
      };
    },
  },

  {
    id: "cs.memory-addressable-capacity",
    subject: "Computer Science",
    topic: "Memory and storage",
    keywords: ["memory", "address bus", "data bus", "word size", "memory capacity", "addressable locations", "primary memory"],
    build(rng) {
      const addressBits = rng.pick([10, 12, 14, 16]);
      const wordBits = rng.pick([8, 16, 32]);
      const locations = 2 ** addressBits;
      const bytesPerLocation = wordBits / 8;
      const capacityKiB = locations * bytesPerLocation / 1024;
      return {
        question: `A computer has an ${addressBits}-bit address bus. Each address identifies one memory location, and each location stores ${wordBits} bits. Calculate the maximum memory capacity in kibibytes (KiB). Use 1 KiB = 1024 bytes.`,
        numeric: exactInteger(capacityKiB),
        working: [
          `The address bus can identify 2^${addressBits} = ${locations} different locations.`,
          `Each location stores ${wordBits} bits = ${bytesPerLocation} bytes.`,
          `Capacity = ${locations} × ${bytesPerLocation} = ${locations * bytesPerLocation} bytes.`,
          `Convert to KiB: ${locations * bytesPerLocation} ÷ 1024 = ${capacityKiB} KiB.`,
        ],
        marks: 4,
        params: { addressBits, wordBits, locations, bytesPerLocation, capacityKiB },
      };
    },
  },

  {
    id: "cs.logic-gates-combined-output",
    subject: "Computer Science",
    topic: "Logic gates",
    keywords: ["logic gates", "truth table", "AND", "OR", "NOT", "XOR", "Boolean logic", "digital circuits"],
    build(rng) {
      const a = rng.int(0, 1);
      const b = rng.int(0, 1);
      const c = rng.int(0, 1);
      const notB = 1 - b;
      const andTerm = a & notB;
      const xorTerm = b ^ c;
      const result = andTerm | xorTerm;
      return {
        question: `A logic circuit has three inputs A, B and C. Its output is defined by the Boolean expression \\(Q=(A \\land \\neg B) \\lor (B \\oplus C)\\).\n\nThe input values are A = ${a}, B = ${b} and C = ${c}. Determine the output Q.`,
        numeric: exactInteger(result),
        working: [
          `NOT B = 1 − ${b} = ${notB}.`,
          `A AND NOT B = ${a} AND ${notB} = ${andTerm}.`,
          `B XOR C = ${b} XOR ${c} = ${xorTerm}; XOR is 1 when the inputs differ.`,
          `Q = ${andTerm} OR ${xorTerm} = ${result}.`,
        ],
        marks: 4,
        params: { a, b, c, notB, andTerm, xorTerm, expected: result },
      };
    },
  },

  {
    id: "cs.combined-array-stack-queue-trace",
    subject: "Computer Science",
    topic: "Arrays and data structures",
    keywords: ["array", "stack", "queue", "pseudocode", "trace table", "LIFO", "FIFO", "data structures"],
    build(rng) {
      const data = [rng.int(2, 8), rng.int(3, 9), rng.int(4, 10)];
      const stackStart = rng.int(1, 5);
      const queueStart = rng.int(2, 7);
      const pushed = rng.int(3, 9);
      const enqueued = rng.int(4, 10);
      const arrayTotal = data[0] + data[1] + data[2];
      const stack = [stackStart, pushed];
      const popped = stack.pop()!;
      const queue = [queueStart, enqueued];
      const dequeued = queue.shift()!;
      const result = arrayTotal + popped + dequeued;
      const trace = [
        `Array A = [${data.join(", ")}]. Total is initialised to 0.`,
        `FOR Index = 1 TO 3: Total ← Total + A[Index]. Total becomes ${arrayTotal}.`,
        `Stack initially contains [${stackStart}]. PUSH ${pushed}, then POP. The popped value is ${popped}.`,
        `Queue initially contains [${queueStart}]. ENQUEUE ${enqueued}, then DEQUEUE. The dequeued value is ${dequeued}.`,
        `Result ← Total + popped value + dequeued value = ${arrayTotal} + ${popped} + ${dequeued} = ${result}.`,
      ];
      return {
        question: `A program uses a 1-based array, a stack (LIFO) and a queue (FIFO).\n\nArray A contains [${data.join(", ")}]. Total is set to 0, then a loop adds A[1], A[2] and A[3] to Total.\n\nThe stack initially contains [${stackStart}]. The program performs PUSH(${pushed}) followed by POP, storing the popped value in S.\n\nThe queue initially contains [${queueStart}]. The program performs ENQUEUE(${enqueued}) followed by DEQUEUE, storing the dequeued value in Q.\n\nFinally, Result ← Total + S + Q. Determine Result.`,
        numeric: exactInteger(result),
        working: trace,
        marks: 5,
        params: { array: data.join(","), stackStart, pushed, popped, queueStart, enqueued, dequeued, arrayTotal, expected: result },
      };
    },
  },

  {
    id: "cs.ipv4-subnet-usable-hosts",
    subject: "Computer Science",
    topic: "Networks and communication",
    keywords: ["network", "networks", "IPv4", "IP address", "subnet", "subnetting", "CIDR", "host", "hosts"],
    level: "alevel",
    build(rng) {
      const prefix = rng.int(25, 29);
      const hostBits = 32 - prefix;
      const totalAddresses = 2 ** hostBits;
      const usableHosts = totalAddresses - 2;
      return {
        question: `An IPv4 subnet uses the prefix length /${prefix}. Assume the subnet follows the conventional IPv4 rule that the network and broadcast addresses cannot be assigned to hosts. Calculate the maximum number of usable host addresses.`,
        numeric: exactInteger(usableHosts),
        working: [
          `Host bits = 32 − ${prefix} = ${hostBits}.`,
          `Total addresses = 2^${hostBits} = ${totalAddresses}.`,
          "Reserve one address for the network identifier and one for the broadcast address.",
          `Usable host addresses = ${totalAddresses} − 2 = ${usableHosts}.`,
        ],
        marks: 3,
        params: { prefix, hostBits, totalAddresses, usableHosts },
      };
    },
  },

  {
    id: "cs.network-transmission-time",
    subject: "Computer Science",
    topic: "Networks and communication",
    keywords: ["network", "networks", "transmission", "transmission time", "bandwidth", "data rate", "bit rate", "internet"],
    level: "alevel",
    build(rng) {
      const sizeMB = rng.int(2, 12);
      const rateMbps = rng.pick([4, 8, 12, 16, 24, 32]);
      const time = sizeMB * 8 / rateMbps;
      return {
        question: `A file of size ${sizeMB} MB is transmitted over a connection with a data rate of ${rateMbps} Mbit/s. Assuming decimal megabytes (1 MB = 8 Mbit) and ignoring overhead, calculate the transmission time in seconds.`,
        numeric: { ...exactInteger(time), unit: "s" },
        working: [`Convert file size: ${sizeMB} MB × 8 = ${sizeMB*8} Mbit.`, `Time = data ÷ data rate = ${sizeMB*8} ÷ ${rateMbps} = ${time} s.`],
        marks: 2,
        params: { sizeMB, rateMbps, time },
      };
    },
  },

  {
    id: "cs.parity-bit-calculation",
    subject: "Computer Science",
    topic: "Data representation",
    keywords: ["parity", "parity bit", "data transmission", "error detection", "binary", "data representation"],
    level: "alevel",
    build(rng) {
      const bits = Array.from({ length: rng.int(6, 10) }, () => String(rng.int(0, 1))).join("");
      const ones = [...bits].filter((bit) => bit === "1").length;
      const parity = rng.pick(["even", "odd"] as const);
      const parityBit = parity === "even" ? ones % 2 : (ones + 1) % 2;
      return {
        question: `A data packet contains the bit sequence ${bits}. An ${parity}-parity system is used. Calculate the parity bit that must be added so that the complete sequence has the required parity.`,
        numeric: exactInteger(parityBit),
        working: [`The data contains ${ones} one-bits.`, parity === "even" ? "Even parity requires an even total number of 1-bits." : "Odd parity requires an odd total number of 1-bits.", `Therefore, the parity bit is ${parityBit}.`],
        marks: 2,
        params: { bits, ones, parity, parityBit },
      };
    },
  },

];
