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
    localOnly: boolean;
    allowPaidAI: boolean;
    hasMedia: boolean;
    shareChainBudget: boolean;
  };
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


const PROVIDER_IDS = PROVIDER_REGISTRY.map(provider => provider.id) as ProviderId[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate a server-owned provider configuration snapshot at runtime. */
export function parseProviderConfiguration(value: unknown): ProviderConfiguration {
  if (!isRecord(value) || !isRecord(value.providers) || !isRecord(value.policy)) {
    throw new TypeError("Invalid provider configuration.");
  }
  for (const key of Object.keys(value.providers)) {
    if (!PROVIDER_IDS.includes(key as ProviderId)) {
      throw new TypeError(`Unknown provider configuration: ${key}`);
    }
  }
  const providers: ProviderConfiguration["providers"] = {};
  for (const id of PROVIDER_IDS) {
    const raw = value.providers[id];
    if (raw === undefined) continue;
    if (!isRecord(raw) || typeof raw.enabled !== "boolean") {
      throw new TypeError(`Invalid configuration for provider: ${id}`);
    }
    if (raw.credentialsAvailable !== undefined && typeof raw.credentialsAvailable !== "boolean") {
      throw new TypeError(`Invalid credential availability for provider: ${id}`);
    }
    if (raw.endpointAvailable !== undefined && typeof raw.endpointAvailable !== "boolean") {
      throw new TypeError(`Invalid endpoint availability for provider: ${id}`);
    }
    providers[id] = {
      enabled: raw.enabled,
      ...(raw.credentialsAvailable === undefined ? {} : { credentialsAvailable: raw.credentialsAvailable }),
      ...(raw.endpointAvailable === undefined ? {} : { endpointAvailable: raw.endpointAvailable }),
    };
  }
  const policy = value.policy;
  const policyKeys = ["preferLocal", "remoteOnly", "localOnly", "allowPaidAI", "hasMedia", "shareChainBudget"] as const;
  for (const key of policyKeys) {
    if (typeof policy[key] !== "boolean") throw new TypeError(`Invalid provider policy flag: ${key}`);
  }
  return {
    providers,
    policy: {
      preferLocal: policy.preferLocal as boolean,
      remoteOnly: policy.remoteOnly as boolean,
      localOnly: policy.localOnly as boolean,
      allowPaidAI: policy.allowPaidAI as boolean,
      hasMedia: policy.hasMedia as boolean,
      shareChainBudget: policy.shareChainBudget as boolean,
    },
  };
}

/** Convert a secret-free configuration snapshot into the shared execution plan. */
export function buildProviderPlanFromConfig(config: ProviderConfiguration): ProviderPlan {
  const definitionFor = (id: ProviderId) => PROVIDER_REGISTRY.find(provider => provider.id === id);
  const configured = (id: ProviderId) => {
    const definition = definitionFor(id);
    if (!definition || (definition.paidPolicyControlled && !config.policy.allowPaidAI)) return false;
    if (config.policy.hasMedia && !definition.capabilities.includes("media")) return false;
    return isProviderConfigured(definition, config.providers[id]);
  };
  const plan = buildProviderPlan({
    hasOllama: configured("ollama"),
    preferLocal: config.policy.preferLocal,
    remoteOnly: config.policy.remoteOnly,
    localOnly: config.policy.localOnly,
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
  plan.shareableProviders = plan.shareableProviders.filter(id =>
    definitionFor(id)?.participatesInSharedBudget === true,
  );
  return plan;
}
