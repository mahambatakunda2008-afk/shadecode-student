import { describe, expect, it } from "vitest";
import { buildChatCompletionsBody, readChatCompletionText } from "./chat-completions";

describe("buildChatCompletionsBody", () => {
  it("builds the shared request shape without optional provider fields", () => {
    expect(buildChatCompletionsBody({ model: "test/model", prompt: "Explain", maxTokens: 300 })).toEqual({
      model: "test/model",
      messages: [{ role: "user", content: "Explain" }],
      max_tokens: 300,
    });
  });

  it("preserves optional reasoning and fallback settings", () => {
    expect(buildChatCompletionsBody({
      model: "test/model", prompt: "Explain", maxTokens: 300,
      reasoningEffort: "low", fallbackModels: ["backup/model"],
    })).toEqual({
      model: "test/model",
      messages: [{ role: "user", content: "Explain" }],
      max_tokens: 300,
      reasoning_effort: "low",
      fallback_models: ["backup/model"],
    });
  });
});

describe("readChatCompletionText", () => {
  it("reads standard string content", () => {
    expect(readChatCompletionText({ choices: [{ message: { content: "Answer" } }] })).toBe("Answer");
  });

  it("joins text parts from providers that return content arrays", () => {
    expect(readChatCompletionText({ choices: [{ message: { content: [{ text: "First" }, { image: {} }, { text: "Second" }] } }] }))
      .toBe("First\nSecond");
  });

  it("returns null for malformed or unsupported payloads", () => {
    expect(readChatCompletionText(null)).toBeNull();
    expect(readChatCompletionText({ choices: [] })).toBeNull();
    expect(readChatCompletionText({ choices: [{ message: { content: 42 } }] })).toBeNull();
  });
});
