#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const ignoredDirectories = new Set([".git", ".next", "node_modules", "coverage", "dist", "build", ".vercel"]);
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts"]);
const roots = ["src", "app", "pages", "scripts", "supabase"];
const rootFiles = ["next.config.ts", "next.config.js", "next.config.mjs", "next.config.cjs", "sentry.client.config.ts", "sentry.server.config.ts", "sentry.edge.config.ts"];

const matches = new Map();
const dynamicAccesses = [];

function record(name, file, line, expression) {
  if (!matches.has(name)) matches.set(name, []);
  matches.get(name).push({ file, line, expression });
}

async function scanFile(file) {
  const source = await readFile(file, "utf8");
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const text = lines[index];
    const patterns = [
      /\bprocess\.env\.([A-Z][A-Z0-9_]*)\b/g,
      /\bprocess\.env\s*\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\]/g,
      /\bimport\.meta\.env\.([A-Z][A-Z0-9_]*)\b/g,
      /\bimport\.meta\.env\s*\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\]/g,
    ];
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        record(match[1], path.relative(root, file).split(path.sep).join("/"), index + 1, match[0]);
      }
    }
    if (/\b(?:process|import\.meta)\.env\s*\[\s*(?!["'])/.test(text)) {
      dynamicAccesses.push({ file: path.relative(root, file).split(path.sep).join("/"), line: index + 1 });
    }
  }
}

async function walk(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".env")) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) await walk(fullPath);
    } else if (entry.isFile() && sourceExtensions.has(path.extname(entry.name))) {
      await scanFile(fullPath);
    }
  }
}

for (const directory of roots) await walk(path.join(root, directory));
for (const file of rootFiles) await scanFile(path.join(root, file)).catch((error) => {
  if (error?.code !== "ENOENT") throw error;
});

const variables = [...matches.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([name, references]) => ({
    name,
    exposure: name.startsWith("NEXT_PUBLIC_") || name.startsWith("VITE_") ? "public/build-time" : "server-or-build-secret; verify usage",
    references: references.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
  }));

const report = {
  generatedAt: new Date().toISOString(),
  variableCount: variables.length,
  variables,
  dynamicEnvironmentAccesses: dynamicAccesses,
  note: "Names and source locations only. This report never reads or prints environment variable values.",
};

process.stdout.write(JSON.stringify(report, null, 2) + "\n");
