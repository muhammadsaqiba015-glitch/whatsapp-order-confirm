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

/**
 * Normalize a raw phone string to E.164 digits (no leading +), which is what the
 * WhatsApp Cloud API `to` field requires (e.g. 923001234567).
 *
 * Handles the common Pakistani checkout formats:
 *  - "+92 300 1234567" / "0092..." → strip the international prefix (keep country code)
 *  - "0300 1234567"    (local trunk 0) → replace the leading 0 with `defaultCallingCode`
 *  - "300 1234567"     (bare subscriber) → prepend `defaultCallingCode`
 *  - "923001234567"    (already international) → left as-is
 *
 * Returns null if there aren't enough digits to be a real number.
 */
export function normalizePhone(
  raw: string | null | undefined,
  defaultCallingCode: string,
): string | null {
  if (!raw) return null;
  const hadPlus = raw.trim().startsWith("+");
  let digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;

  const cc = defaultCallingCode.replace(/[^\d]/g, "");

  if (hadPlus) {
    // Explicit international format — trust it, just drop the +.
  } else if (digits.startsWith("00")) {
    // International access code (00 92 ...) → keep the country code.
    digits = digits.slice(2);
  } else if (digits.startsWith("0")) {
    // Local trunk prefix (0300...) → swap the 0 for the country calling code.
    digits = cc + digits.slice(1);
  } else if (cc && !digits.startsWith(cc)) {
    // Bare local subscriber number (300...) → prepend the country calling code.
    digits = cc + digits;
  }

  return digits.length >= 8 ? digits : null;
}

/** Best-effort customer phone, normalized to E.164 digits (no +). */
export function extractPhone(
  order: OrderPayload,
  defaultCallingCode: string,
): string | null {
  const raw =
    order.shipping_address?.phone ||
    order.billing_address?.phone ||
    order.phone ||
    null;
  return normalizePhone(raw, defaultCallingCode);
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
