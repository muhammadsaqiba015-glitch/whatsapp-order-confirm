import { vi, describe, it, expect, beforeEach } from "vitest";

// Mock Shopify so importing confirmation.ts needs no real credentials, and so we can
// assert that the order gets tagged. Everything else (DB, mock WhatsApp) runs for real.
const graphql = vi.fn(async () => ({
  json: async () => ({ data: { tagsAdd: { userErrors: [] } } }),
}));
vi.mock("../shopify.server", () => ({
  unauthenticated: { admin: vi.fn(async () => ({ admin: { graphql } })) },
}));

import prisma from "../db.server";
import { handleOrderCreated, handleButtonReply } from "./confirmation";

const shop = "integration-test.myshopify.com";

const codOrder = {
  id: 999001,
  name: "#TEST-1",
  financial_status: "pending", // unpaid => treated as COD
  customer: { first_name: "Ali", last_name: "Khan" },
  shipping_address: { phone: "+92 300 1234567" },
  line_items: [{ title: "Blue Hoodie" }],
};

describe("confirmation pipeline (order -> send -> reply -> tag)", () => {
  beforeEach(async () => {
    await prisma.confirmation.deleteMany({ where: { shopDomain: shop } });
    await prisma.shopSettings.deleteMany({ where: { shopDomain: shop } });
    graphql.mockClear();
  });

  it("sends a confirmation for a COD order", async () => {
    const id = await handleOrderCreated(shop, codOrder as never);
    expect(id).toBeTruthy();

    const row = await prisma.confirmation.findUnique({ where: { id: id! } });
    expect(row?.status).toBe("SENT");
    expect(row?.customerName).toBe("Ali Khan");
    expect(row?.customerPhone).toBe("923001234567");
    expect(row?.waMessageId).toBeTruthy();
  });

  it("marks CONFIRMED and tags the order when the customer taps Confirm", async () => {
    const id = await handleOrderCreated(shop, codOrder as never);
    await handleButtonReply(`CONFIRM_${id}`);

    const row = await prisma.confirmation.findUnique({ where: { id: id! } });
    expect(row?.status).toBe("CONFIRMED");
    // Order was tagged via the Admin API.
    expect(graphql).toHaveBeenCalledOnce();
  });

  it("marks CANCELLED when the customer taps Cancel", async () => {
    const id = await handleOrderCreated(shop, codOrder as never);
    await handleButtonReply(`CANCEL_${id}`);

    const row = await prisma.confirmation.findUnique({ where: { id: id! } });
    expect(row?.status).toBe("CANCELLED");
  });

  it("skips a prepaid (paid) order", async () => {
    const paid = {
      ...codOrder,
      financial_status: "paid",
      payment_gateway_names: ["Stripe"],
    };
    const id = await handleOrderCreated(shop, paid as never);
    expect(id).toBeNull();
  });

  it("does not send twice for the same order (idempotent)", async () => {
    const id1 = await handleOrderCreated(shop, codOrder as never);
    const id2 = await handleOrderCreated(shop, codOrder as never);
    expect(id2).toBe(id1);
    const rows = await prisma.confirmation.findMany({
      where: { shopDomain: shop, orderId: String(codOrder.id) },
    });
    expect(rows.length).toBe(1);
  });
});
