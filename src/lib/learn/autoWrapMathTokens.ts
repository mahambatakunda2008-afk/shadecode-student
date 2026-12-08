const MATH_TOKEN = /(\\[a-zA-Z]+(?:\{[^{}]*\}){0,2}|[A-Za-z0-9)\]][\^_](?:\{[^{}]*\}|[A-Za-z0-9+\-]+)|[A-Za-z0-9]*[∫∑√±×÷≠≤≥→∞θπΔ][A-Za-z0-9+\-=./]*)/g;

/** Add math delimiters to plain-text expressions without rewriting literal code. */
export function autoWrapMathTokens(text: string): string {
  const protectedSegments = /(\`\`\`[\s\S]*?(?:\`\`\`|$)|\`[^\`\n]*\`|\$\$[\s\S]*?\$\$|\$(?!\$)[^\n$]+?\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/g;
  return text.split(protectedSegments).map((part) => {
    if (!part || /^(?:\`\`\`|\`|\$\$?|\s*\\\(|\s*\\\[)/.test(part)) return part;
    return part.replace(MATH_TOKEN, (token) => "$" + token + "$");
  }).join("");
}
