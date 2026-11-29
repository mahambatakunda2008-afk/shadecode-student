import { describe, expect, it, vi } from "vitest";
import { createBraveWebSearchSource, createClassicPublicWebSearchSource, createTavilyWebSearchSource } from "../web-search";

describe("open web knowledge search adapters", () => {
  it("maps Brave web results into provenance-preserving unverified resources", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      web: { results: [
        { title: "Wave motion", url: "https://physics.example.org/waves", description: "An introduction to wave motion." },
        { title: "Unsafe", url: "javascript:alert(1)", description: "Ignore" },
      ] },
    }), { status: 200 }));
    const source = createBraveWebSearchSource("test-key", fetcher as unknown as typeof fetch);
    const results = await source.search({ query: "wave motion", subject: "Physics" }, new AbortController().signal);
    expect(results).toHaveLength(1);
    expect(results[0].metadata.title).toBe("Wave motion");
    expect(results[0].metadata.source).toBe("https://physics.example.org/waves");
    expect(results[0].metadata.verificationStatus).toBe("unverified");
    expect(results[0].content).toMatchObject({ kind: "web-search-result", snippet: "An introduction to wave motion." });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("uses Tavily result content while rejecting non-HTTPS URLs", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      results: [
        { title: "Photosynthesis", url: "https://biology.example.org/photo", content: "Light energy is converted to chemical energy.", raw_content: "Photosynthesis is the process by which plants convert light energy into chemical energy. It occurs in chloroplasts." },
        { title: "Local", url: "http://127.0.0.1/private", content: "Not a public source." },
      ],
    }), { status: 200 }));
    const source = createTavilyWebSearchSource("test-key", fetcher as unknown as typeof fetch);
    const results = await source.search({ query: "photosynthesis" }, new AbortController().signal);
    expect(results).toHaveLength(1);
    expect(results[0].metadata.title).toBe("Photosynthesis");
    expect(results[0].content).toMatchObject({ extraction: "provider-extracted page text" });
    expect((results[0].content as { pageText: string }).pageText).toContain("chloroplasts");
  });

  it("fails clearly on provider errors", async () => {
    const fetcher = vi.fn(async () => new Response("unavailable", { status: 503 }));
    const source = createBraveWebSearchSource("test-key", fetcher as unknown as typeof fetch);
    await expect(source.search({ query: "gravity" }, new AbortController().signal)).rejects.toThrow("HTTP 503");
  });
});


describe("Classic public web search fallback", () => {
  it("searches the public web without a paid provider and preserves source provenance", async () => {
    const html = `
      <div class="result">
        <a class="result__a" href="https://html.duckduckgo.com/l/?uddg=https%3A%2F%2Fphysics.example.org%2Fwave-interference">Wave interference and diffraction</a>
        <div class="result__snippet">Wave interference occurs when two or more waves overlap. Diffraction is the spreading of waves.</div>
      </div>
      <div class="result">
        <a class="result__a" href="https://biology.example.org/photosynthesis">Photosynthesis</a>
        <div class="result__snippet">Photosynthesis converts light energy into chemical energy.</div>
      </div>`;
    let requestedUrl = "";
    let requestedInit: RequestInit | undefined;
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requestedUrl = String(input);
      requestedInit = init;
      return new Response(html, {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    });
    const source = createClassicPublicWebSearchSource(fetcher as unknown as typeof fetch);
    const results = await source.search({
      query: "wave interference diffraction",
      subject: "Physics",
      limit: 5,
    }, new AbortController().signal);

    expect(fetcher).toHaveBeenCalledOnce();
    expect(requestedUrl).toContain("html.duckduckgo.com/html/");
    expect(requestedInit).toMatchObject({ redirect: "error", method: "GET" });
    expect(results).toHaveLength(1);
    expect(results[0].metadata).toMatchObject({
      title: "Wave interference and diffraction",
      subject: "Physics",
      source: "https://physics.example.org/wave-interference",
      verificationStatus: "unverified",
    });
    expect(results[0].content).toMatchObject({
      kind: "web-search-result",
      extraction: "search-result excerpt only",
    });
  });

  it("rejects a failed public search instead of returning fabricated results", async () => {
    const fetcher = vi.fn(async () => new Response("unavailable", { status: 503 }));
    const source = createClassicPublicWebSearchSource(fetcher as unknown as typeof fetch);
    await expect(source.search({ query: "kinematics", subject: "Physics" }, new AbortController().signal))
      .rejects.toThrow("HTTP 503");
  });
});
