import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRememberedUser, getLocalLearnerId, rememberActiveUser } from "./identity";

const TEST_DEVICE_UUID = "123e4567-e89b-12d3-a456-426614174000";

function installStorage(cryptoApi: Partial<Crypto> | undefined = {
  randomUUID: () => TEST_DEVICE_UUID,
}) {
  const values = new Map<string, string>();
  vi.stubGlobal("window", cryptoApi ? { crypto: cryptoApi } : {});
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}

afterEach(() => vi.unstubAllGlobals());

describe("device-local learner identity", () => {
  it("creates and reuses a stable device workspace without signing in", () => {
    const values = installStorage();
    const first = getLocalLearnerId();
    expect(first).toBe(`device:${TEST_DEVICE_UUID}`);
    expect(getLocalLearnerId()).toBe(first);
    expect(values.get("shadecode:device-learner-id")).toBe(first);
  });

  it("uses secure random bytes when randomUUID is unavailable", () => {
    const values = installStorage({
      getRandomValues: ((bytes: Uint8Array) => {
        bytes.fill(0xab);
        return bytes;
      }) as Crypto["getRandomValues"],
    });
    const id = getLocalLearnerId();
    expect(id).toBe(`device:${"ab".repeat(16)}`);
    expect(values.get("shadecode:device-learner-id")).toBe(id);
  });

  it("does not create an identity when secure randomness is unavailable", () => {
    const values = installStorage();
    vi.stubGlobal("window", {});
    const id = getLocalLearnerId();
    expect(id).toBeNull();
    expect(values.has("shadecode:device-learner-id")).toBe(false);
  });

  it("uses an existing signed-in learner's local namespace when present", () => {
    installStorage();
    rememberActiveUser("account-user");
    expect(getLocalLearnerId()).toBe("account-user");
  });

  it("keeps the device workspace after account sign-out clears the remembered account", () => {
    installStorage();
    const guest = getLocalLearnerId();
    rememberActiveUser("account-user");
    clearRememberedUser();
    expect(getLocalLearnerId()).toBe(guest);
  });

  it("switches local namespaces between accounts without merging their identities", () => {
    installStorage();
    const guest = getLocalLearnerId();
    rememberActiveUser("account-a");
    expect(getLocalLearnerId()).toBe("account-a");
    rememberActiveUser("account-b");
    expect(getLocalLearnerId()).toBe("account-b");
    clearRememberedUser();
    expect(getLocalLearnerId()).toBe(guest);
  });
});
