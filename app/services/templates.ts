// In-app catalog of confirmation templates.
//
// The real copy lives in Meta-approved (utility) templates. Here we map our keys to:
//  - the Meta template name per language (what we send),
//  - a preview string per language (what the dashboard shows),
//  - a builder for the ordered body variables ({{1}},{{2}},...).
//
// Every template uses the same body variable order: [customerName, productName, orderName].
// Keep the approved Meta templates in sync with that order and with two quick-reply
// buttons in this order: index 0 = Confirm, index 1 = Cancel.

export type Language = "en" | "ur";

export interface ConfirmationContext {
  customerName: string;
  productName: string;
  orderName: string;
}

export interface TemplateDef {
  key: string;
  label: string;
  metaTemplateName: Record<Language, string>;
  preview: Record<Language, string>;
}

export const CONFIRM_BUTTON_INDEX = 0;
export const CANCEL_BUTTON_INDEX = 1;

export const TEMPLATES: TemplateDef[] = [
  {
    key: "confirm_simple",
    label: "Simple",
    metaTemplateName: { en: "cod_confirm_simple_en", ur: "cod_confirm_simple_ur" },
    preview: {
      en: "Hi {{1}}, please confirm order {{3}} for {{2}}.",
      ur: "ہائے {{1}}، براہ کرم {{2}} کے لیے آرڈر {{3}} کی تصدیق کریں۔",
    },
  },
  {
    key: "confirm_friendly",
    label: "Friendly",
    metaTemplateName: { en: "cod_confirm_friendly_en", ur: "cod_confirm_friendly_ur" },
    preview: {
      en: "Hi {{1}}! 👋 Thanks for ordering {{2}}. Please confirm order {{3}} so we can ship it out. Tap a button below 👇",
      ur: "ہائے {{1}}! 👋 {{2}} آرڈر کرنے کا شکریہ۔ براہ کرم آرڈر {{3}} کی تصدیق کریں تاکہ ہم اسے بھیج سکیں۔ 👇",
    },
  },
  {
    key: "confirm_detailed",
    label: "Detailed",
    metaTemplateName: { en: "cod_confirm_detailed_en", ur: "cod_confirm_detailed_ur" },
    preview: {
      en: "Hi {{1}}, confirming your order {{3}} for {{2}}. Tap Confirm to proceed, or Cancel if you no longer want it.",
      ur: "ہائے {{1}}، آپ کے آرڈر {{3}} ({{2}}) کی تصدیق کر رہے ہیں۔ آگے بڑھنے کے لیے تصدیق کریں، یا منسوخ کریں۔",
    },
  },
];

export function getTemplate(key: string): TemplateDef {
  return TEMPLATES.find((t) => t.key === key) ?? TEMPLATES[0];
}

/** Ordered body variables for the approved template's {{1}},{{2}},{{3}}. */
export function buildBodyParams(ctx: ConfirmationContext): string[] {
  return [ctx.customerName, ctx.productName, ctx.orderName];
}

/** Render the dashboard preview with real values substituted. */
export function renderPreview(
  key: string,
  language: Language,
  ctx: ConfirmationContext,
): string {
  const params = buildBodyParams(ctx);
  return getTemplate(key).preview[language].replace(
    /\{\{(\d+)\}\}/g,
    (_m, n) => params[Number(n) - 1] ?? "",
  );
}
