import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { VirtualLabAnalysis } from "./analysis";
import { isValidVirtualLabAnalysis } from "./analysis";
import type { VirtualLabActivity } from "./contracts";
import type { VirtualLabAttempt } from "./attempts";

export async function requestVirtualLabAnalysis(
  activity: VirtualLabActivity,
  attempt: VirtualLabAttempt,
): Promise<VirtualLabAnalysis> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error("Could not verify your Shadecode session.");
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Sign in to analyse and review your Virtual Lab work.");

  const response = await fetch("/api/virtual-lab/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ activityId: activity.id, activityVersion: activity.version, attempt }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
      ? payload.error
      : "Cortex could not analyse this experiment right now.";
    throw new Error(message);
  }
  if (!payload || typeof payload !== "object" || !("analysis" in payload) || !isValidVirtualLabAnalysis(payload.analysis)) {
    throw new Error("Cortex returned an invalid analysis. Your original work remains unchanged.");
  }
  return payload.analysis;
}
