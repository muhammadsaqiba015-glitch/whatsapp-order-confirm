import { describe, it, expect } from "vitest";
import { getTemplate, buildBodyParams, renderPreview, TEMPLATES } from "./templates";

const ctx = { customerName: "Ali", productName: "Blue Hoodie", orderName: "#1001" };

describe("getTemplate", () => {
  it("returns the requested template", () => {
    expect(getTemplate("confirm_simple").key).toBe("confirm_simple");
  });
  it("falls back to the first template for an unknown key", () => {
    expect(getTemplate("does-not-exist").key).toBe(TEMPLATES[0].key);
  });
});

describe("buildBodyParams", () => {
  it("orders variables as [name, product, order]", () => {
    expect(buildBodyParams(ctx)).toEqual(["Ali", "Blue Hoodie", "#1001"]);
  });
});

describe("renderPreview", () => {
  it("substitutes every variable in English", () => {
    const out = renderPreview("confirm_simple", "en", ctx);
    expect(out).toContain("Ali");
    expect(out).toContain("Blue Hoodie");
    expect(out).toContain("#1001");
    expect(out).not.toContain("{{");
  });
  it("renders Urdu with no leftover placeholders", () => {
    const out = renderPreview("confirm_friendly", "ur", ctx);
    expect(out).toContain("Blue Hoodie");
    expect(out).not.toContain("{{");
  });
});
