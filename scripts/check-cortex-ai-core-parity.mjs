import { readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const sourceRoot = path.join(root, "src/lib/ai-core");
const denoRoot = path.join(root, "supabase/functions/cortex-chat/_shared/ai-core");

// This is the runtime-neutral surface intentionally shared with the Deno Edge Function.
// Keep the list explicit so a newly added shared module cannot silently escape parity checks.
const sharedModules = [
  "attempt.ts",
  "budget.ts",
  "chat-completion-transport.ts",
  "chat-completions.ts",
  "circuit-breaker.ts",
  "cloudflare-ai.ts",
  "cortex-chat-contract.ts",
  "gemini-content.ts",
  "gemini-transport.ts",
  "hedge.ts",
  "provider-attempt.ts",
  "provider-coordinator.ts",
  "provider-error.ts",
  "provider-plan.ts",
  "provider-registry.ts",
];

function normaliseRuntimeImports(source) {
  // Deno requires explicit TypeScript extensions; Node/Next's bundler source does not.
  return source.replace(
    /(from\s+["'])(\.{1,2}\/[^"']+)\.ts(["'])/g,
    "$1$2$3",
  );
}

const failures = [];
for (const file of sharedModules) {
  const sourcePath = path.join(sourceRoot, file);
  const denoPath = path.join(denoRoot, file);
  let source;
  let deno;
  try {
    [source, deno] = await Promise.all([
      readFile(sourcePath, "utf8"),
      readFile(denoPath, "utf8"),
    ]);
  } catch (error) {
    failures.push(\`${file}: missing source or Deno mirror (\${error.message})\`);
    continue;
  }

  if (normaliseRuntimeImports(source) !== normaliseRuntimeImports(deno)) {
    failures.push(\`${file}: implementation differs after normalising runtime import extensions\`);
  }
}

if (failures.length) {
  console.error("Cortex Node/Deno AI-core parity check failed:");
  for (const failure of failures) console.error(\` - \${failure}\`);
  process.exitCode = 1;
} else {
  console.log(\`Cortex Node/Deno AI-core parity verified for \${sharedModules.length} shared modules.\`);
}
