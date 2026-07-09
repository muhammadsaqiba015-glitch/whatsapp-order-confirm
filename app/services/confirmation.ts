import prisma from "../db.server";
import { unauthenticated } from "../shopify.server";
import {
  customerName,
  extractPhone,
  isCodOrder,
  productSummary,
  type OrderPayload,
} from "../lib/cod";
import { getWhatsAppProvider } from "../whatsapp";
import {
  CANCEL_BUTTON_INDEX,
  CONFIRM_BUTTON_INDEX,
  buildBodyParams,
  getTemplate,
  type Language,
} from "./templates";

/** Get (or lazily create) per-shop settings. */
export async function getSettings(shopDomain: string) {
  return prisma.shopSettings.upsert({
    where: { shopDomain },
    update: {},
    // Broadened default so admin-created / "payment pending" test orders (gateway
    // "manual" or empty) are treated as COD too. Merchants can narrow this later.
    // Both defaults are overridable via env for a fresh shop.
    create: {
      shopDomain,
      codGatewayMatch:
        process.env.DEFAULT_COD_MATCH || "cash on delivery|cod|manual|cash",
      defaultCountryCode: process.env.DEFAULT_COUNTRY_CODE || "92",
    },
  });
}

/**
 * Entry point for `orders/create`. No-op for non-COD orders or when disabled.
 * Returns the created Confirmation id, or null if skipped.
 */
export async function handleOrderCreated(
  shopDomain: string,
  order: OrderPayload,
): Promise<string | null> {
  const settings = await getSettings(shopDomain);
  if (!settings.enabled) return null;

  const cod = isCodOrder(order, settings.codGatewayMatch);
  console.log(
    `[confirmation] order ${order.name} gateways=${JSON.stringify(
      order.payment_gateway_names ?? [],
    )} financial_status=${order.financial_status ?? "?"} cod=${cod}`,
  );
  if (!cod) return null;

  // Idempotency: Shopify can deliver orders/create more than once. Never send twice
  // for the same order.
  const orderId = String(order.id);
  const existing = await prisma.confirmation.findFirst({
    where: { shopDomain, orderId },
  });
  if (existing) {
    console.log(`[confirmation] order ${order.name} already handled — skipping duplicate`);
    return existing.id;
  }

  const phone = extractPhone(order, settings.defaultCountryCode);
  if (!phone) {
    console.warn(`[confirmation] no phone for order ${order.name} (${shopDomain})`);
    return null;
  }

  const language = settings.language as Language;
  const ctx = {
    customerName: customerName(order),
    productName: productSummary(order),
    orderName: order.name,
  };

  let confirmation;
  try {
    confirmation = await prisma.confirmation.create({
      data: {
        shopDomain,
        orderId,
        orderName: order.name,
        customerName: ctx.customerName,
        customerPhone: phone,
        status: "PENDING",
        templateKey: settings.templateKey,
        language,
      },
    });
  } catch (err) {
    // Lost a race with a concurrent duplicate delivery (unique shopDomain+orderId).
    if ((err as { code?: string })?.code === "P2002") {
      console.log(`[confirmation] order ${order.name} race — already created, skipping`);
      return null;
    }
    throw err;
  }

  try {
    const template = getTemplate(settings.templateKey);
    const { messageId } = await getWhatsAppProvider().sendTemplate({
      toPhone: phone,
      metaTemplateName: template.metaTemplateName[language],
      language,
      bodyParams: buildBodyParams(ctx),
      buttons: [
        { index: CONFIRM_BUTTON_INDEX, payload: `CONFIRM_${confirmation.id}` },
        { index: CANCEL_BUTTON_INDEX, payload: `CANCEL_${confirmation.id}` },
      ],
      fromPhoneNumberId: settings.whatsappPhoneNumberId || undefined,
    });

    await prisma.confirmation.update({
      where: { id: confirmation.id },
      data: { status: "SENT", waMessageId: messageId, sentAt: new Date() },
    });
  } catch (err) {
    await prisma.confirmation.update({
      where: { id: confirmation.id },
      data: { status: "FAILED", error: String(err) },
    });
    throw err;
  }

  return confirmation.id;
}

/**
 * Entry point for an inbound WhatsApp button tap. Payload is CONFIRM_<id> / CANCEL_<id>.
 */
export async function handleButtonReply(payload: string): Promise<void> {
  const match = /^(CONFIRM|CANCEL)_(.+)$/.exec(payload);
  if (!match) return;
  const [, action, confirmationId] = match;

  const confirmation = await prisma.confirmation.findUnique({
    where: { id: confirmationId },
  });
  if (!confirmation) {
    console.warn(`[confirmation] reply for unknown id ${confirmationId}`);
    return;
  }
  // Ignore if already resolved (e.g. duplicate webhook delivery).
  if (confirmation.status === "CONFIRMED" || confirmation.status === "CANCELLED") return;

  const confirmed = action === "CONFIRM";
  await prisma.confirmation.update({
    where: { id: confirmation.id },
    data: { status: confirmed ? "CONFIRMED" : "CANCELLED", respondedAt: new Date() },
  });

  await tagOrder(
    confirmation.shopDomain,
    confirmation.orderId,
    confirmed ? "WA-Confirmed" : "WA-Cancelled",
  );
}

/** Add a tag to the order via the Admin GraphQL API (offline session). */
async function tagOrder(shopDomain: string, orderId: string, tag: string): Promise<void> {
  const { admin } = await unauthenticated.admin(shopDomain);
  const gid = `gid://shopify/Order/${orderId}`;
  const res = await admin.graphql(
    `#graphql
    mutation AddTag($id: ID!, $tags: [String!]!) {
      tagsAdd(id: $id, tags: $tags) {
        userErrors { field message }
      }
    }`,
    { variables: { id: gid, tags: [tag] } },
  );
  const body = (await res.json()) as {
    data?: { tagsAdd?: { userErrors: { message: string }[] } };
  };
  const errors = body.data?.tagsAdd?.userErrors ?? [];
  if (errors.length) {
    console.error(`[confirmation] tagsAdd failed for ${orderId}:`, errors);
  }
}
