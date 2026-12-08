import { createRng, freshSeed } from "./rng";

export interface MemoryAddressQuizQuestion {
  id: number;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const LETTERS = ["A", "B", "C", "D"] as const;

function formatHex(value: number): string {
  return `0x${value.toString(16).toUpperCase()}`;
}

function choices(correct: string, distractors: string[], seed: number) {
  const values = [correct, ...distractors].filter((value, index, all) => all.indexOf(value) === index).slice(0, 4);
  const shuffled = createRng(seed).shuffle(values);
  return {
    options: shuffled.map((value, index) => `${LETTERS[index]}) ${value}`),
    correctIndex: shuffled.indexOf(correct),
  };
}

/**
 * Recognise lessons that actually teach array element address arithmetic.
 * This is deliberately narrower than "arrays" or "memory" alone, so unrelated
 * data-structure lessons continue through their normal quiz path.
 */
export function isArrayMemoryAddressLesson(subject: string, title: string, content: string): boolean {
  if (!/computer\s*science|\bcs\b/i.test(subject)) return false;
  const text = `${title}\n${content}`;
  return /\barrays?\b/i.test(text)
    && /memory\s+addresses?|base\s+addresses?/i.test(text)
    && /element\s+size|byte\s+offset|index\s*[×x*]/i.test(text);
}

/**
 * A small deterministic assessment for array memory-address lessons.
 * Arithmetic is calculated in code, never entrusted to a generated answer key.
 */
export function buildArrayMemoryAddressQuiz(count = 5, seed = freshSeed()): MemoryAddressQuizQuestion[] {
  const templates: Array<Omit<MemoryAddressQuizQuestion, "id" | "options" | "correctIndex"> & { correct: string; distractors: string[] }> = [
    (() => {
      const base = 0x3000, index = 5, size = 4, offset = index * size, answer = formatHex(base + offset);
      return {
        question: `An int array starts at base address ${formatHex(base)}. Each int occupies ${size} bytes. What is the address of the element at index ${index} (zero-based indexing)?`,
        correct: answer,
        distractors: [formatHex(base + index), formatHex(base + offset - size), formatHex(base + offset + size)],
        explanation: `Offset = index × element size = ${index} × ${size} = ${offset} bytes (0x${offset.toString(16).toUpperCase()}). Address = ${formatHex(base)} + 0x${offset.toString(16).toUpperCase()} = ${answer}.`,
      };
    })(),
    (() => {
      const base = 0x2000, index = 3, size = 8, offset = index * size, answer = formatHex(base + offset);
      return {
        question: `A double array starts at ${formatHex(base)} and each double occupies ${size} bytes. Which address holds the element at index ${index}?`,
        correct: answer,
        distractors: [formatHex(base + index), formatHex(base + offset - size), formatHex(base + offset + 12)],
        explanation: `Offset = ${index} × ${size} = ${offset} bytes = 0x${offset.toString(16).toUpperCase()}. Therefore, address = ${formatHex(base)} + 0x${offset.toString(16).toUpperCase()} = ${answer}.`,
      };
    })(),
    (() => {
      const base = 0x5000, index = 7, size = 1, offset = index * size, answer = formatHex(base + offset);
      return {
        question: `A character array begins at ${formatHex(base)}. Each character occupies ${size} byte. What is the address of element ${index} using zero-based indexing?`,
        correct: answer,
        distractors: [formatHex(base + index - 1), formatHex(base + index + 1), formatHex(base + index * 2)],
        explanation: `Each character occupies one byte, so the offset is ${index} × 1 = ${offset} bytes. The address is ${formatHex(base)} + ${offset} = ${answer}.`,
      };
    })(),
    (() => {
      const index = 6, size = 2, offset = index * size;
      return {
        question: `A 16-bit integer array uses ${size} bytes per element. What decimal byte offset is required to reach index ${index}?`,
        correct: String(offset),
        distractors: [String(index), String(offset - size), String(offset + size)],
        explanation: `Byte offset = index × element size = ${index} × ${size} = ${offset} bytes.`,
      };
    })(),
    {
      question: "Which method correctly calculates the address of an array element when the base address and element size are known?",
      correct: "Base address + (index × element size)",
      distractors: [
        "Base address + index",
        "Base address × (index + element size)",
        "Base address + (element size ÷ index)",
      ],
      explanation: "The index is zero-based, and each step advances by one complete element. Multiply the index by the element size to obtain the byte offset, then add that offset to the base address.",
    },
  ];

  return templates.slice(0, Math.max(1, Math.min(Math.floor(count) || 5, templates.length))).map((template, index) => {
    const { options, correctIndex } = choices(template.correct, template.distractors, seed + index * 31);
    return {
      id: index + 1,
      question: template.question,
      options,
      correctIndex,
      explanation: template.explanation,
    };
  });
}
