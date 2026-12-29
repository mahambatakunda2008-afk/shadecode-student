import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateBrowserLocal: vi.fn(),
  getBrowserLocalModelStatus: vi.fn(),
}));

vi.mock("@/lib/cortex/localModel", () => ({
  generateBrowserLocal: mocks.generateBrowserLocal,
  getBrowserLocalModelStatus: mocks.getBrowserLocalModelStatus,
}));

import { runHybridJson } from "./hybridJson";

const validate = (value: unknown): value is { answer: string } =>
  !!value && typeof value === "object" &&
  typeof (value as { answer?: unknown }).answer === "string";

describe("Cortex hybrid execution preferences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("navigator", {});
    mocks.getBrowserLocalModelStatus.mockReturnValue({
      status: "ready", progress: 100, modelId: "test-local-model",
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("runs only the warm local model in local-only mode", async () => {
    mocks.generateBrowserLocal.mockResolvedValue('{"answer":"local result"}');
    const cloud = vi.fn().mockResolvedValue({ answer: "cloud result" });

    await expect(runHybridJson({
      localPrompt: "Return an answer object.",
      cloud,
      validate,
      executionMode: "local-only",
    })).resolves.toEqual({ answer: "local result" });

    expect(mocks.generateBrowserLocal).toHaveBeenCalledTimes(1);
    expect(cloud).not.toHaveBeenCalled();
  });

  it("refuses local-only execution when the local model is not warm", async () => {
    mocks.getBrowserLocalModelStatus.mockReturnValue({
      status: "available", progress: 0, modelId: "test-local-model",
    });
    const cloud = vi.fn().mockResolvedValue({ answer: "cloud result" });

    await expect(runHybridJson({
      localPrompt: "Return an answer object.",
      cloud,
      validate,
      executionMode: "local-only",
    })).rejects.toThrow("Prepare the local model");

    expect(mocks.generateBrowserLocal).not.toHaveBeenCalled();
    expect(cloud).not.toHaveBeenCalled();
  });

  it("uses only cloud when cloud-only mode is selected", async () => {
    const cloud = vi.fn().mockResolvedValue({ answer: "cloud result" });

    await expect(runHybridJson({
      localPrompt: "Return an answer object.",
      cloud,
      validate,
      executionMode: "cloud-only",
    })).resolves.toEqual({ answer: "cloud result" });

    expect(cloud).toHaveBeenCalledTimes(1);
    expect(mocks.generateBrowserLocal).not.toHaveBeenCalled();
  });
});
