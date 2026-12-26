/**
 * Ask the active service worker to remove private offline caches and wait for
 * its explicit acknowledgement. A timeout or missing worker is reported as
 * failure so an erasure coordinator cannot claim complete local cleanup.
 */
export async function clearAccountServiceWorkerData(timeoutMs = 3000): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || typeof MessageChannel === "undefined") {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const worker = navigator.serviceWorker.controller ?? registration?.active;
    if (!worker) return false;
    return await new Promise<boolean>((resolve) => {
      const channel = new MessageChannel();
      let settled = false;
      const finish = (success: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        channel.port1.close();
        channel.port2.close();
        resolve(success);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      channel.port1.onmessage = (event: MessageEvent) => {
        finish(event.data?.type === "ACCOUNT_DATA_CLEARED");
      };
      channel.port1.onmessageerror = () => finish(false);
      try {
        worker.postMessage({ type: "CLEAR_ACCOUNT_DATA" }, [channel.port2]);
      } catch {
        finish(false);
      }
    });
  } catch {
    return false;
  }
}
