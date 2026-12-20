export interface ChatCompletionsBodyOptions {
  model: string;
  prompt: string;
  maxTokens: number;
  reasoningEffort?: "low" | "medium" | "high";
  fallbackModels?: string[];
}

/** Build the provider-neutral subset shared by OpenAI-compatible chat-completions APIs. */
export function buildChatCompletionsBody(options: ChatCompletionsBodyOptions): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: options.model,
    messages: [{ role: "user", content: options.prompt }],
    max_tokens: options.maxTokens,
  };
  if (options.reasoningEffort) body.reasoning_effort = options.reasoningEffort;
  if (options.fallbackModels?.length) body.fallback_models = [...options.fallbackModels];
  return body;
}

/** Read standard string content and multimodal text-part arrays without provider-specific assumptions. */
export function readChatCompletionText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length || !choices[0] || typeof choices[0] !== "object") return null;
  const message = (choices[0] as { message?: unknown }).message;
  if (!message || typeof message !== "object") return null;
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const parts = content
    .map(part => part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
      ? (part as { text: string }).text
      : "")
    .filter(Boolean);
  return parts.length ? parts.join("\n") : null;
}
