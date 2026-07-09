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
//
// This endpoint accepts two kinds of caller:
//  1. Meta directly — authenticated by the `x-hub-signature-256` HMAC (WA_APP_SECRET).
//  2. The Supabase/CRM backend relaying a copy of the event — authenticated by a
//     shared `x-relay-secret` header (RELAY_SHARED_SECRET). Because the published
//     Meta app can only point its one webhook URL at the CRM, the CRM forwards
//     inbound WhatsApp events to us; the relay may re-serialize the body, so we
//     can't rely on the Meta HMAC surviving and use a shared secret instead.
export const action = async ({ request }: ActionFunctionArgs) => {
  const raw = await request.text();

  if (!isAuthentic(raw, request.headers)) {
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

function isAuthentic(raw: string, headers: Headers): boolean {
  const appSecret = process.env.WA_APP_SECRET;
  const relaySecret = process.env.RELAY_SHARED_SECRET;

  // Path 1: request straight from Meta (or a byte-exact relay) — verify the HMAC.
  const sig = headers.get("x-hub-signature-256");
  if (appSecret && sig) return verifyMetaSignature(raw, sig, appSecret);

  // Path 2: relayed from the Supabase/CRM backend — shared secret header.
  if (relaySecret) {
    return timingSafeEqualStr(headers.get("x-relay-secret"), relaySecret);
  }

  // Dev: no secret configured at all → accept (mock provider, local testing).
  return !appSecret && !relaySecret;
}

function verifyMetaSignature(raw: string, header: string, secret: string): boolean {
  const expected =
    "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  return timingSafeEqualStr(header, expected);
}

/** Constant-time string compare that never throws on length mismatch. */
function timingSafeEqualStr(a: string | null, b: string): boolean {
  if (!a) return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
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
