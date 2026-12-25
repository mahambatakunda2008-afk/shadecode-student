export type OutboxClaimedJob = { id: string; claim_token: string };
export type OutboxFinishResult = {
  data: boolean | null;
  error: { message: string } | null;
};

export type OutboxBatchResult = {
  claimed: number;
  completed: number;
  failed: number;
  acknowledgementFailed: number;
};

type ProcessOutboxBatchOptions<Job extends OutboxClaimedJob> = {
  jobs: Job[];
  process: (job: Job) => Promise<void>;
  finish: (job: Job, errorMessage: string | null) => Promise<OutboxFinishResult>;
  acknowledgeFailure: (job: Job, errorMessage: string) => Promise<boolean>;
  onFailure?: (job: Job, errorMessage: string) => void;
};

/**
 * Runs a claimed batch sequentially. A job is counted completed only after the
 * completion RPC confirms the lease was finalized. Processing and completion
 * failures are routed through the failure acknowledgement path.
 */
export async function processOutboxBatch<Job extends OutboxClaimedJob>({
  jobs,
  process,
  finish,
  acknowledgeFailure,
  onFailure = () => undefined,
}: ProcessOutboxBatchOptions<Job>): Promise<OutboxBatchResult> {
  const result: OutboxBatchResult = {
    claimed: jobs.length,
    completed: 0,
    failed: 0,
    acknowledgementFailed: 0,
  };

  for (const job of jobs) {
    try {
      await process(job);
      const completion = await finish(job, null);
      if (completion.error || completion.data !== true) {
        throw new Error(completion.error?.message || "Outbox completion lease was lost");
      }
      result.completed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown outbox processing error";
      onFailure(job, message);
      let acknowledged = false;
      try {
        acknowledged = await acknowledgeFailure(job, message);
      } catch {
        acknowledged = false;
      }
      if (!acknowledged) result.acknowledgementFailed += 1;
      result.failed += 1;
    }
  }

  return result;
}
