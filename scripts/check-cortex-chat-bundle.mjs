import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const modules = [
  "cortex-chat-contract.ts", "provider-registry.ts", "provider-coordinator.ts",
  "provider-attempt.ts", "circuit-breaker.ts", "budget.ts", "gemini-transport.ts",
  "chat-completion-transport.ts", "chat-completions.ts", "cloudflare-ai.ts",
  "provider-plan.ts", "hedge.ts", "attempt.ts", "provider-error.ts", "gemini-content.ts",
];
const root = process.cwd();
const sourceRoot = resolve(root, "src/lib/ai-core");
const bundleRoot = resolve(root, "supabase/functions/cortex-chat/_shared/ai-core");
const mismatches = modules.filter((name) => {
  const source = readFileSync(resolve(sourceRoot, name), "utf8");
  const bundled = readFileSync(resolve(bundleRoot, name), "utf8")
    .replace(/(from\s+["']\.\/[^"']+)\.ts(["'])/g, "$1$2");
  return source !== bundled;
});
if (mismatches.length) {
  console.error("Cortex Edge Function bundle is out of sync:", mismatches.join(", "));
  process.exitCode = 1;
} else {
  console.log("Cortex Edge Function bundle is in sync (" + modules.length + " modules).");
}
