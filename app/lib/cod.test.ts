import { describe, it, expect } from "vitest";
import { isCodOrder, extractPhone, customerName, type OrderPayload } from "./cod";

const COD = "cash on delivery|cod";
const base = { id: 1, name: "#1001" };

describe("isCodOrder", () => {
  it("matches a COD gateway label", () => {
    const order = { ...base, payment_gateway_names: ["Cash on Delivery (COD)"] } as OrderPayload;
    expect(isCodOrder(order, COD)).toBe(true);
  });
  it("is false for prepaid gateways", () => {
    const order = { ...base, payment_gateway_names: ["Stripe"] } as OrderPayload;
    expect(isCodOrder(order, COD)).toBe(false);
  });
  it("treats an unpaid order with no gateway as COD", () => {
    const order = { ...base, financial_status: "pending" } as OrderPayload;
    expect(isCodOrder(order, COD)).toBe(true);
  });
});

describe("extractPhone", () => {
  it("keeps an already-international number (+ prefix)", () => {
    const order = { ...base, shipping_address: { phone: "+92 300 1234567" } } as OrderPayload;
    expect(extractPhone(order, "92")).toBe("923001234567");
  });
  it("converts a local trunk-0 number to E.164", () => {
    const order = { ...base, shipping_address: { phone: "0300 1234567" } } as OrderPayload;
    expect(extractPhone(order, "92")).toBe("923001234567");
  });
  it("strips the 00 international access code", () => {
    const order = { ...base, phone: "0092 300 1234567" } as OrderPayload;
    expect(extractPhone(order, "92")).toBe("923001234567");
  });
  it("prepends the country code to a bare subscriber number", () => {
    const order = { ...base, phone: "300 1234567" } as OrderPayload;
    expect(extractPhone(order, "92")).toBe("923001234567");
  });
  it("prefers shipping address over billing and normalizes it", () => {
    const order = {
      ...base,
      shipping_address: { phone: "03001234567" },
      billing_address: { phone: "03331111111" },
    } as OrderPayload;
    expect(extractPhone(order, "92")).toBe("923001234567");
  });
  it("returns null when missing or too short", () => {
    expect(extractPhone(base as OrderPayload, "92")).toBeNull();
    expect(extractPhone({ ...base, phone: "12" } as OrderPayload, "92")).toBeNull();
  });
});

describe("customerName", () => {
  it("joins first and last name", () => {
    const order = { ...base, customer: { first_name: "Ali", last_name: "Khan" } } as OrderPayload;
    expect(customerName(order)).toBe("Ali Khan");
  });
  it("falls back to 'there' when no name", () => {
    expect(customerName(base as OrderPayload)).toBe("there");
  });
});
