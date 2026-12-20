import { buildProviderPlan, type ProviderPlan } from "./provider-plan";

export type ProviderId =
  | "ollama"
  | "gemini"
  | "groq"
  | "openrouter"
  | "cloudflare"
  | "openai"
  | "caimex";

export type ProviderCapability = "text" | "media";
export type ProviderExecution = "local" | "remote";

export interface ProviderDefinition {
  id: ProviderId;
  execution: ProviderExecution;
  capabilities: readonly ProviderCapability[];
  credentialNames: readonly string[];
  requiresEndpoint: boolean;
  paidPolicyControlled: boolean;
  participatesInSharedBudget: boolean;
}

/**
 * Static, secret-free provider catalogue. Names are configuration keys only;
 * secret values must never be placed in this registry or sent to clients.
 */
export const PROVIDER_REGISTRY: readonly ProviderDefinition[] = [
  {
    id: "ollama",
    execution: "local",
    capabilities: ["text"],
    credentialNames: [],
    requiresEndpoint: true,
    paidPolicyControlled: false,
    participatesInSharedBudget: false,
  },
  {
    id: "gemini",
    execution: "remote",
    capabilities: ["text", "media"],
    credentialNames: ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3", "GEMINI_API_KEY_4"],
    requiresEndpoint: false,
    paidPolicyControlled: false,
    participatesInSharedBudget: true,
  },
  {
    id: "groq",
    execution: "remote",
    capabilities: ["text"],
    credentialNames: ["GROQ_API_KEY"],
    requiresEndpoint: false,
    paidPolicyControlled: false,
    participatesInSharedBudget: true,
  },
  {
    id: "openrouter",
    execution: "remote",
    capabilities: ["text"],
    credentialNames: ["OPENROUTER_API_KEY"],
    requiresEndpoint: false,
    paidPolicyControlled: false,
    participatesInSharedBudget: true,
  },
  {
    id: "cloudflare",
    execution: "remote",
    capabilities: ["text"],
    credentialNames: ["CLOUDFLARE_API_TOKEN"],
    requiresEndpoint: false,
    paidPolicyControlled: false,
    participatesInSharedBudget: true,
  },
  {
    id: "openai",
    execution: "remote",
    capabilities: ["text"],
    credentialNames: ["OPENAI_API_KEY"],
    requiresEndpoint: false,
    paidPolicyControlled: true,
    participatesInSharedBudget: false,
  },
  {
    id: "caimex",
    execution: "remote",
    capabilities: ["text"],
    credentialNames: ["CAIMEX_API_KEY"],
    requiresEndpoint: false,
    paidPolicyControlled: false,
    participatesInSharedBudget: false,
  },
] as const;

export interface ProviderConfigurationEntry {
  enabled: boolean;
  credentialsAvailable?: boolean;
  endpointAvailable?: boolean;
}

export interface ProviderConfiguration {
  providers: Partial<Record<ProviderId, ProviderConfigurationEntry>>;
  policy: {
    preferLocal: boolean;
    remoteOnly: boolean;
    allowPaidAI: boolean;
    hasMedia: boolean;
    shareChainBudget: boolean;
  };
}

export interface ProviderPlan {
  orderedProviders: ProviderId[];
  shareableProviders: ProviderId[];
  hedgedProviders: ["gemini", "groq"];
}

export function isProviderConfigured(
  definition: ProviderDefinition,
  entry: ProviderConfigurationEntry | undefined,
): boolean {
  if (!entry?.enabled) return false;
  if (definition.credentialNames.length > 0 && entry.credentialsAvailable !== true) return false;
  if (definition.requiresEndpoint && entry.endpointAvailable !== true) return false;
  return true;
}

/** Convert a secret-free configuration snapshot into the shared execution plan. */
export function buildProviderPlanFromConfig(config: ProviderConfiguration): ProviderPlan {
  const configured = (id: ProviderId) => {
    const definition = PROVIDER_REGISTRY.find(provider => provider.id === id);
    return Boolean(definition && isProviderConfigured(definition, config.providers[id]));
  };
  return buildProviderPlan({
    hasOllama: configured("ollama"),
    preferLocal: config.policy.preferLocal,
    remoteOnly: config.policy.remoteOnly,
    hasGemini: configured("gemini"),
    hasGroq: configured("groq"),
    hasOpenRouter: configured("openrouter"),
    hasCloudflare: configured("cloudflare"),
    hasOpenAI: configured("openai"),
    allowPaidAI: config.policy.allowPaidAI,
    hasCaimex: configured("caimex"),
    hasMedia: config.policy.hasMedia,
    shareChainBudget: config.policy.shareChainBudget,
  });
}
