import { afterEach, describe, expect, it, vi } from "vitest";
import { getRememberedLearnerProfileId, rememberActiveLearnerProfile, resolveLocalIdentity } from "./identityContext";

afterEach(() => vi.unstubAllGlobals());

describe("typed local identity context", () => {
  it("resolves device, workspace, learner profile and account as separate dimensions", async () => {
    const values = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
    vi.stubGlobal("window", { localStorage });
    rememberActiveLearnerProfile("learner-profile:one");

    const identity = await resolveLocalIdentity({
      getDeviceId: async () => "device:one",
      getWorkspaceId: () => "workspace:one",
      getLearnerProfileId: getRememberedLearnerProfileId,
      getAccountId: () => "account:one",
    });

    expect(identity).toEqual({
      deviceId: "device:one",
      workspaceId: "workspace:one",
      learnerProfileId: "learner-profile:one",
      accountId: "account:one",
    });
    expect(identity.workspaceId).not.toBe(identity.accountId);
  });

  it("does not fabricate a device identity when device storage is unavailable", async () => {
    const identity = await resolveLocalIdentity({
      getDeviceId: async () => { throw new Error("IndexedDB unavailable"); },
      getWorkspaceId: () => "workspace:guest",
      getLearnerProfileId: () => null,
      getAccountId: () => null,
    });
    expect(identity).toEqual({
      deviceId: null,
      workspaceId: "workspace:guest",
      learnerProfileId: null,
      accountId: null,
    });
  });

  it("clears only the learner-profile pointer when passed null", () => {
    const values = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
    vi.stubGlobal("window", { localStorage });
    rememberActiveLearnerProfile("learner-profile:one");
    rememberActiveLearnerProfile(null);
    expect(getRememberedLearnerProfileId()).toBeNull();
  });
});
