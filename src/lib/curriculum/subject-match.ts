const SUBJECT_ALIASES: Record<string, string[]> = {
  mathematics: ["maths", "mathematics", "mathematical"],
  physics: ["physics"],
  "computer-science": ["computer science", "computer-science", "computing"],
};

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function aliasesFor(value: string): string[] {
  const key = normalize(value).replace(/ /g, "-");
  const canonical = Object.entries(SUBJECT_ALIASES).find(([id, aliases]) =>
    id === key || aliases.some((alias) => normalize(alias) === normalize(value))
  )?.[0];
  return canonical ? [canonical, ...SUBJECT_ALIASES[canonical]].map(normalize) : [normalize(value)];
}

/** Prefer the explicitly selected subject; use prompt matching only for older callers. */
export function matchCurriculumSubject<T extends { subjectId: string; subjectName?: string }>(
  identities: T[],
  requestedSubject: string,
  prompt: string,
): T | null {
  if (normalize(requestedSubject)) {
    const requestedAliases = aliasesFor(requestedSubject);
    const matches = identities.filter((item) => {
      const candidates = [...aliasesFor(item.subjectId), ...(item.subjectName ? aliasesFor(item.subjectName) : [])];
      return requestedAliases.some((alias) => candidates.includes(alias));
    });
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return null;
  }

  const normalizedPrompt = normalize(prompt);
  const matches = identities.filter((item) => [item.subjectName ?? "", item.subjectId].filter(Boolean).some((candidate) =>
    aliasesFor(candidate).some((alias) => alias.length >= 4 && normalizedPrompt.includes(alias))
  ));
  return matches.length === 1 ? matches[0] : identities.length === 1 ? identities[0] : null;
}
