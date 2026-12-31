import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const sourceRoot = path.join(root, "src/lib/ai-core");
const denoRoot = path.join(root, "supabase/functions/cortex-chat/_shared/ai-core");
const mode = process.argv[2];

if (mode !== "--write" && mode !== "--check") {
  console.error("Usage: node scripts/sync-cortex-ai-core.mjs --write|--check");
  process.exit(2);
}

// Node/Next source is canonical. Deno mirrors are generated with explicit .ts
// extensions, which Deno requires for local TypeScript module imports.
const modules = [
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

function toDenoSource(source) {
  return source.replace(
    /(from\\s+["'])(\\.{1,2}\\/[^"']+)(["'])/g,
    (_match, prefix, specifier, quote) => {
      const hasExtension = /\\.[a-z0-9]+$/i.test(specifier);
      return prefix + (hasExtension ? specifier : specifier + ".ts") + quote;
    },
  );
}

const failures = [];
for (const file of modules) {
  const sourcePath = path.join(sourceRoot, file);
  const targetPath = path.join(denoRoot, file);
  let expected;
  let actual;
  try {
    expected = toDenoSource(await readFile(sourcePath, "utf8"));
    if (mode === "--check") actual = await readFile(targetPath, "utf8");
  } catch (error) {
    failures.push(file + ": " + error.message);
    continue;
  }

  if (mode === "--write") {
    await writeFile(targetPath, expected, "utf8");
  } else if (actual !== expected) {
    failures.push(file + ": Deno mirror is stale; run npm run sync:cortex-ai-core");
  }
}

if (failures.length) {
  console.error("Cortex AI-core generation check failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exitCode = 1;
} else {
  console.log(
    mode === "--write"
      ? "Generated " + modules.length + " Deno AI-core modules from the Node source."
      : "Verified " + modules.length + " generated Deno AI-core modules against the Node source.",
  );
}
