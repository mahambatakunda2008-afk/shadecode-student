import { assertEquals } from "jsr:@std/assert";
import { acknowledgeFailedOutboxJob } from "./failure-acknowledgement.ts";

Deno.test("failure acknowledgement succeeds when RPC confirms persistence", async () => {
  const logs: Record<string, string>[] = [];
  const result = await acknowledgeFailedOutboxJob({
    finish: async () => ({ data: true, error: null }),
    log: (entry) => logs.push(entry),
  });
  assertEquals(result, true);
  assertEquals(logs, []);
});

Deno.test("failure acknowledgement reports an RPC error without exposing its message", async () => {
  const logs: Record<string, string>[] = [];
  const result = await acknowledgeFailedOutboxJob({
    finish: async () => ({ data: null, error: { message: "sensitive database detail" } }),
    log: (entry) => logs.push(entry),
  });
  assertEquals(result, false);
  assertEquals(logs, [{ event: "failure_acknowledgement_failed", reason: "rpc_error" }]);
});

Deno.test("failure acknowledgement reports a false stale-lease result", async () => {
  const logs: Record<string, string>[] = [];
  const result = await acknowledgeFailedOutboxJob({
    finish: async () => ({ data: false, error: null }),
    log: (entry) => logs.push(entry),
  });
  assertEquals(result, false);
  assertEquals(logs, [{ event: "failure_acknowledgement_failed", reason: "lease_not_finalized" }]);
});
