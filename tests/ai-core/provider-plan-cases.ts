const empty = {
  hasOllama: false,
  preferLocal: false,
  remoteOnly: false,
  hasGemini: false,
  hasGroq: false,
  hasOpenRouter: false,
  hasCloudflare: false,
  hasOpenAI: false,
  allowPaidAI: false,
  hasCaimex: false,
  hasMedia: false,
  shareChainBudget: false,
};

export const providerPlanConformanceCases = [
  {
    name: "preserves configured remote provider order",
    input: { ...empty, hasGemini: true, hasGroq: true, hasOpenRouter: true, hasCloudflare: true, hasOpenAI: true, allowPaidAI: true, hasCaimex: true },
    expected: {
      orderedProviders: ["gemini", "groq", "openrouter", "cloudflare", "openai", "caimex"],
      shareableProviders: [],
      hedgedProviders: ["gemini", "groq"],
    },
  },
  {
    name: "restricts media requests to Gemini",
    input: { ...empty, hasMedia: true, hasGemini: true, hasGroq: true, hasOpenRouter: true, hasCloudflare: true, hasOpenAI: true, allowPaidAI: true, hasCaimex: true, hasOllama: true, preferLocal: true },
    expected: {
      orderedProviders: ["gemini"],
      shareableProviders: [],
      hedgedProviders: ["gemini", "groq"],
    },
  },
  {
    name: "excludes local inference for remote-only requests",
    input: { ...empty, hasOllama: true, preferLocal: true, remoteOnly: true, hasGemini: true },
    expected: {
      orderedProviders: ["gemini"],
      shareableProviders: [],
      hedgedProviders: ["gemini", "groq"],
    },
  },
  {
    name: "shares chain budget only across eligible configured providers",
    input: { ...empty, shareChainBudget: true, hasGemini: true, hasGroq: true, hasOpenRouter: true, hasCloudflare: true, hasOpenAI: true, allowPaidAI: true, hasCaimex: true },
    expected: {
      orderedProviders: ["gemini", "groq", "openrouter", "cloudflare", "openai", "caimex"],
      shareableProviders: ["groq", "openrouter", "cloudflare", "gemini"],
      hedgedProviders: ["gemini", "groq"],
    },
  },
  {
    name: "does not create a text-provider budget for media requests",
    input: { ...empty, hasMedia: true, shareChainBudget: true, hasGemini: true, hasGroq: true },
    expected: {
      orderedProviders: ["gemini"],
      shareableProviders: [],
      hedgedProviders: ["gemini", "groq"],
    },
  },
  {
    name: "keeps the Gemini/Groq hedge explicit",
    input: empty,
    expected: {
      orderedProviders: [],
      shareableProviders: [],
      hedgedProviders: ["gemini", "groq"],
    },
  },
] as const;
