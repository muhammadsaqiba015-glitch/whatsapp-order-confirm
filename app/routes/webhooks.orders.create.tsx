import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { handleOrderCreated } from "../services/confirmation";
import type { OrderPayload } from "../lib/cod";

// Shopify `orders/create`. `authenticate.webhook` verifies the HMAC for us.
export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload } = await authenticate.webhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);

  // Respond fast and never 500 on business-logic errors (avoids Shopify retry storms).
  // A durable queue with retries replaces this try/catch in a later phase.
  try {
    await handleOrderCreated(shop, payload as OrderPayload);
  } catch (err) {
    console.error(`[webhooks] orders/create failed for ${shop}:`, err);
  }

  return new Response();
};
