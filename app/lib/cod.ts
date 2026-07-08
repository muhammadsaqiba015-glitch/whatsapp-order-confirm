/** Minimal shape of the Shopify order webhook payload we rely on. */
export interface OrderPayload {
  id: number | string;
  name: string; // e.g. "#1001"
  payment_gateway_names?: string[];
  customer?: { first_name?: string | null; last_name?: string | null } | null;
  shipping_address?: { phone?: string | null } | null;
  billing_address?: { phone?: string | null } | null;
  phone?: string | null;
  financial_status?: string | null; // "pending" | "paid" | ...
  line_items?: { title?: string | null; name?: string | null }[];
}

/**
 * True if the order looks like Cash-on-Delivery:
 *  - any payment gateway label matches the shop's COD regex, OR
 *  - there is no gateway and the order is unpaid (the typical COD / "payment
 *    pending" case, and what admin-created test orders look like).
 */
export function isCodOrder(order: OrderPayload, codMatch: string): boolean {
  const gateways = order.payment_gateway_names ?? [];
  const re = new RegExp(codMatch, "i");
  if (gateways.some((g) => re.test(g))) return true;

  const status = (order.financial_status ?? "").toLowerCase();
  const noGateway = gateways.length === 0;
  return noGateway && (status === "pending" || status === "");
}

/** Best-effort customer phone, normalized to E.164 digits (no +). */
export function extractPhone(order: OrderPayload): string | null {
  const raw =
    order.shipping_address?.phone ||
    order.billing_address?.phone ||
    order.phone ||
    null;
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, "");
  return digits.length >= 8 ? digits : null;
}

export function customerName(order: OrderPayload): string {
  const first = order.customer?.first_name?.trim();
  const last = order.customer?.last_name?.trim();
  return [first, last].filter(Boolean).join(" ") || "there";
}

/** Short summary of what was ordered, e.g. "Blue Hoodie" or "Blue Hoodie + 2 more". */
export function productSummary(order: OrderPayload): string {
  const items = order.line_items ?? [];
  const first = (items[0]?.title || items[0]?.name || "").trim();
  if (!first) return "your order";
  return items.length > 1 ? `${first} + ${items.length - 1} more` : first;
}
