import "server-only";

type Channel = "whatsapp" | "sms" | "email";

export async function syncCentralCommunicationConsent(input: {
  channel: Channel;
  recipient: string;
  purpose: string;
  granted: boolean;
}): Promise<void> {
  const endpoint = process.env.SHADECODE_COMMUNICATIONS_API_URL?.trim();
  const key = process.env.SHADECODE_COMMUNICATIONS_API_KEY?.trim();
  if (!endpoint || !key) throw new Error("Shared Communications API is not configured.");
  const consentUrl = endpoint.replace(/\/messages\/?$/, "/consents");
  if (consentUrl === endpoint) throw new Error("Shared Communications URL must target the messages endpoint.");

  const response = await fetch(consentUrl, {
    method: "PUT",
    headers: { Authorization: \`Bearer \${key}\`, "Content-Type": "application/json" },
    body: JSON.stringify({
      productId: "sc-student",
      channel: input.channel,
      recipient: input.recipient,
      purpose: input.purpose,
      action: input.granted ? "grant" : "revoke",
      source: "sc-student-account-preferences",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(\`Central consent update failed (\${response.status}).\`);
}
