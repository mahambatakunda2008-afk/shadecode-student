export const providerCoordinatorConformanceCases = [
  {
    name: "continues in configured order after empty and rejected providers",
    orderedProviders: ["local", "gemini", "groq"],
    outcomes: { local: null, gemini: "reject", groq: "recovered answer" },
    expectedOrder: ["local", "gemini", "groq"],
    expected: {
      provider: "groq",
      value: "recovered answer",
      attemptedProviders: ["local", "gemini", "groq"],
    },
  },
  {
    name: "stops immediately after the first successful provider",
    orderedProviders: ["ollama", "gemini", "groq"],
    outcomes: { ollama: "local answer", gemini: "remote answer", groq: null },
    expectedOrder: ["ollama"],
    expected: {
      provider: "ollama",
      value: "local answer",
      attemptedProviders: ["ollama"],
    },
  },
  {
    name: "returns null after exhausting all providers",
    orderedProviders: ["gemini", "groq", "openrouter"],
    outcomes: { gemini: null, groq: "reject", openrouter: null },
    expectedOrder: ["gemini", "groq", "openrouter"],
    expected: null,
  },
] as const;
