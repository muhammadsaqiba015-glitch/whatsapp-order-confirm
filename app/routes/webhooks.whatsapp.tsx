import crypto from "node:crypto";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { handleButtonReply } from "../services/confirmation";

// GET: Meta webhook verification handshake.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(challenge ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
};

// POST: inbound messages (we care about quick-reply button taps).
export const action = async ({ request }: ActionFunctionArgs) => {
  const raw = await request.text();

  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 401 });
  }

  const body = JSON.parse(raw) as MetaWebhookBody;

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const message of change.value?.messages ?? []) {
        if (message.type === "button" && message.button?.payload) {
          try {
            await handleButtonReply(message.button.payload);
          } catch (err) {
            console.error("[webhooks:whatsapp] reply handling failed:", err);
          }
        }
      }
    }
  }

  // Always 200 quickly so Meta doesn't retry.
  return new Response("OK", { status: 200 });
};

function verifySignature(raw: string, header: string | null): boolean {
  const secret = process.env.WA_APP_SECRET;
  // In mock/dev without a secret configured, skip verification.
  if (!secret) return true;
  if (!header) return false;
  const expected =
    "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

interface MetaWebhookBody {
  entry?: {
    changes?: {
      value?: {
        messages?: {
          type: string;
          button?: { payload?: string; text?: string };
        }[];
      };
    }[];
  }[];
}
