export type VirtualLabPlatform = "web" | "android" | "desktop";
export type CapabilityAvailability = "available" | "limited" | "planned" | "unavailable";

export interface VirtualLabPlatformSupport {
  availability: CapabilityAvailability;
  offline: boolean;
  notes?: string;
}

export interface VirtualLabCapability {
  id: string;
  version: number;
  label: string;
  description: string;
  deterministic: boolean;
  platforms: Record<VirtualLabPlatform, VirtualLabPlatformSupport>;
}

export interface CapabilityResolution {
  ready: boolean;
  platform: VirtualLabPlatform;
  offlineRequested: boolean;
  resolved: Array<{ capability: VirtualLabCapability; support: VirtualLabPlatformSupport }>;
  blocked: Array<{ capabilityId: string; reason: string }>;
  warnings: string[];
}

/**
 * This registry describes the currently evidenced source-level capability baseline.
 * Do not upgrade a platform to available until its real implementation and tests exist.
 */
export const VIRTUAL_LAB_CAPABILITIES: readonly VirtualLabCapability[] = [
  {
    id: "graph.plot",
    version: 1,
    label: "Interactive graph plotting",
    description: "Plot and inspect learner-entered data points and curves.",
    deterministic: true,
    platforms: {
      web: { availability: "available", offline: true, notes: "Existing Biology practical graph workspace; general shared integration remains in progress." },
      android: { availability: "planned", offline: false, notes: "Native parity is tracked separately." },
      desktop: { availability: "limited", offline: false, notes: "Web workspace can be used in a desktop browser; native desktop parity is unverified." },
    },
  },
  {
    id: "biology.drawing",
    version: 1,
    label: "Biological drawing workspace",
    description: "Create structured specimen drawings with pointer, touch, stylus or keyboard input.",
    deterministic: true,
    platforms: {
      web: { availability: "available", offline: true, notes: "Existing Biology practical workspace; stored in browser localStorage." },
      android: { availability: "planned", offline: false, notes: "Native renderer and process-death recovery are not yet verified." },
      desktop: { availability: "limited", offline: false, notes: "Browser surface exists; dedicated desktop parity is unverified." },
    },
  },
  {
    id: "measurement.magnification",
    version: 1,
    label: "Magnification calculator",
    description: "Convert units and calculate magnification from image and actual size.",
    deterministic: true,
    platforms: {
      web: { availability: "available", offline: true },
      android: { availability: "planned", offline: false },
      desktop: { availability: "limited", offline: false },
    },
  },
  {
    id: "comp-lab.browser-execution",
    version: 1,
    label: "Browser-supported code execution",
    description: "Execute only languages and environments backed by a genuine browser runtime.",
    deterministic: false,
    platforms: {
      web: { availability: "limited", offline: false, notes: "Capability depends on the selected Comp Lab environment and its runtime." },
      android: { availability: "planned", offline: false },
      desktop: { availability: "limited", offline: false, notes: "Desktop browser use is not equivalent to a native compiler." },
    },
  },
  {
    id: "comp-lab.native-toolchain",
    version: 1,
    label: "Native compiler and runtime",
    description: "Run languages through detected, sandboxed native toolchains such as JVM, .NET and C/C++ compilers.",
    deterministic: false,
    platforms: {
      web: { availability: "unavailable", offline: false, notes: "A browser page is not a native compiler." },
      android: { availability: "planned", offline: false },
      desktop: { availability: "planned", offline: false, notes: "Requires the native companion and runtime broker." },
    },
  },
  {
    id: "chemistry.titration",
    version: 1,
    label: "Chemistry titration simulation",
    description: "A validated quantitative titration model with transparent assumptions.",
    deterministic: true,
    platforms: {
      web: { availability: "planned", offline: false },
      android: { availability: "planned", offline: false },
      desktop: { availability: "planned", offline: false },
    },
  },
  {
    id: "physics.circuit-simulation",
    version: 1,
    label: "Physics circuit simulation",
    description: "A validated circuit model with measurable electrical quantities.",
    deterministic: true,
    platforms: {
      web: { availability: "planned", offline: false },
      android: { availability: "planned", offline: false },
      desktop: { availability: "planned", offline: false },
    },
  },
  {
    id: "statistics.analysis",
    version: 1,
    label: "Statistical analysis",
    description: "Deterministic calculations and analysis for learner-collected datasets.",
    deterministic: true,
    platforms: {
      web: { availability: "planned", offline: false },
      android: { availability: "planned", offline: false },
      desktop: { availability: "planned", offline: false },
    },
  },
];

export function getVirtualLabCapability(id: string): VirtualLabCapability | undefined {
  return VIRTUAL_LAB_CAPABILITIES.find((capability) => capability.id === id);
}

export function resolveVirtualLabCapabilities(
  requiredCapabilityIds: readonly string[],
  platform: VirtualLabPlatform,
  offlineRequested = false,
  registry: readonly VirtualLabCapability[] = VIRTUAL_LAB_CAPABILITIES,
): CapabilityResolution {
  const resolved: CapabilityResolution["resolved"] = [];
  const blocked: CapabilityResolution["blocked"] = [];
  const warnings: string[] = [];
  const uniqueIds = [...new Set(requiredCapabilityIds)];

  for (const id of uniqueIds) {
    const capability = registry.find((item) => item.id === id);
    if (!capability) {
      blocked.push({ capabilityId: id, reason: "Capability is not registered." });
      continue;
    }

    const support = capability.platforms[platform];
    if (support.availability === "planned" || support.availability === "unavailable") {
      blocked.push({ capabilityId: id, reason: support.notes ?? `Capability is ${support.availability} on ${platform}.` });
      continue;
    }
    if (offlineRequested && !support.offline) {
      blocked.push({ capabilityId: id, reason: "This capability is not verified for offline use on the selected platform." });
      continue;
    }
    resolved.push({ capability, support });
    if (support.availability === "limited") {
      warnings.push(`${capability.label} is available with limitations on ${platform}.`);
    }
    if (support.notes) warnings.push(support.notes);
  }

  return { ready: blocked.length === 0, platform, offlineRequested, resolved, blocked, warnings: [...new Set(warnings)] };
}
