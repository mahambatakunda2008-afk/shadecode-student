import { assertEquals } from "jsr:@std/assert";
import { processOutboxBatch } from "./process-batch.ts";

type Job = { id: string; claim_token: string };
const jobs: Job[] = [
  { id: "job-1", claim_token: "token-1" },
  { id: "job-2", claim_token: "token-2" },
];

Deno.test("batch marks a job completed only after the completion lease is confirmed", async () => {
  const processed: string[] = [];
  const result = await processOutboxBatch({
    jobs: [jobs[0]],
    process: async (job) => { processed.push(job.id); },
    finish: async () => ({ data: true, error: null }),
    acknowledgeFailure: async () => false,
  });

  assertEquals(processed, ["job-1"]);
  assertEquals(result, { claimed: 1, completed: 1, failed: 0, acknowledgementFailed: 0 });
});

Deno.test("processing failure is acknowledged and counted without stopping the batch", async () => {
  const processed: string[] = [];
  const acknowledged: string[] = [];
  const result = await processOutboxBatch({
    jobs,
    process: async (job) => {
      processed.push(job.id);
      if (job.id === "job-1") throw new Error("projection unavailable");
    },
    finish: async () => ({ data: true, error: null }),
    acknowledgeFailure: async (job, message) => {
      acknowledged.push(`${job.id}:${message}`);
      return true;
    },
  });

  assertEquals(processed, ["job-1", "job-2"]);
  assertEquals(acknowledged, ["job-1:projection unavailable"]);
  assertEquals(result, { claimed: 2, completed: 1, failed: 1, acknowledgementFailed: 0 });
});

Deno.test("a completion RPC error is routed to failure acknowledgement", async () => {
  const acknowledged: string[] = [];
  const result = await processOutboxBatch({
    jobs: [jobs[0]],
    process: async () => undefined,
    finish: async (_job, errorMessage) => errorMessage === null
      ? { data: null, error: { message: "completion RPC unavailable" } }
      : { data: true, error: null },
    acknowledgeFailure: async (_job, message) => {
      acknowledged.push(message);
      return true;
    },
  });

  assertEquals(acknowledged, ["completion RPC unavailable"]);
  assertEquals(result, { claimed: 1, completed: 0, failed: 1, acknowledgementFailed: 0 });
});

Deno.test("false or thrown failure acknowledgement is counted separately", async () => {
  const result = await processOutboxBatch({
    jobs: [jobs[0]],
    process: async () => { throw new Error("projection failed"); },
    finish: async () => ({ data: true, error: null }),
    acknowledgeFailure: async () => { throw new Error("unexpected adapter failure"); },
  });

  assertEquals(result, { claimed: 1, completed: 0, failed: 1, acknowledgementFailed: 1 });
});
