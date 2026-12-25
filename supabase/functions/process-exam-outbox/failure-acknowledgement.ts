export type FinishOutboxRpcResult = {
  data: boolean | null;
  error: { message: string } | null;
};

type AcknowledgeFailureOptions = {
  finish: () => Promise<FinishOutboxRpcResult>;
  log?: (entry: Record<string, string>) => void;
};

export async function acknowledgeFailedOutboxJob({
  finish,
  log = (entry) => console.error("[exam-outbox]", entry),
}: AcknowledgeFailureOptions): Promise<boolean> {
  try {
    const { data, error } = await finish();
    if (error) {
      log({ event: "failure_acknowledgement_failed", reason: "rpc_error" });
      return false;
    }
    if (data !== true) {
      log({ event: "failure_acknowledgement_failed", reason: "lease_not_finalized" });
      return false;
    }
    return true;
  } catch {
    log({ event: "failure_acknowledgement_failed", reason: "rpc_threw" });
    return false;
  }
}
