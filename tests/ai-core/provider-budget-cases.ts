const common = {
  remainingMs: 8_000,
  perProviderMaxMs: 6_500,
  shareableProviders: ["groq", "openrouter", "cloudflare", "gemini"],
  attemptedProviders: [],
  shareableProviderMaxMs: 6_500,
  hardTimeoutGraceMs: 250,
  geminiPhaseShare: 0.6,
};

export const providerBudgetConformanceCases = [
  {
    name: "caps a non-shareable provider at the remaining chain budget",
    input: { ...common, provider: "openai", remainingMs: 4_000 },
    expected: 4_000,
  },
  {
    name: "returns zero when no chain time remains",
    input: { ...common, provider: "groq", remainingMs: 0 },
    expected: 0,
  },
  {
    name: "allocates a fair share to a non-priority provider",
    input: { ...common, provider: "groq" },
    expected: 1_750,
  },
  {
    name: "allocates the configured priority phase share to Gemini",
    input: { ...common, provider: "gemini" },
    expected: 4_550,
  },
  {
    name: "respects the per-provider maximum",
    input: { ...common, provider: "gemini", remainingMs: 20_000, shareableProviderMaxMs: 3_000 },
    expected: 3_000,
  },
  {
    name: "clamps invalid and negative time inputs safely",
    input: { ...common, provider: "openai", remainingMs: Number.NaN, perProviderMaxMs: -50 },
    expected: 0,
  },
] as const;
