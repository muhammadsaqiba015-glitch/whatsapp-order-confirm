import { CloudWhatsAppProvider } from "./cloud.provider";
import { MockWhatsAppProvider } from "./mock.provider";
import type { WhatsAppProvider } from "./provider";

export * from "./provider";

let provider: WhatsAppProvider | null = null;

/** Returns the configured provider (mock | cloud), built once. */
export function getWhatsAppProvider(): WhatsAppProvider {
  if (provider) return provider;

  if (process.env.WHATSAPP_PROVIDER === "cloud") {
    provider = new CloudWhatsAppProvider(
      requireEnv("WA_ACCESS_TOKEN"),
      requireEnv("WA_PHONE_NUMBER_ID"),
      process.env.WA_API_VERSION || "v21.0",
    );
  } else {
    provider = new MockWhatsAppProvider();
  }
  return provider;
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}
