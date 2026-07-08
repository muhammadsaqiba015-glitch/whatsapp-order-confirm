import type { SendResult, SendTemplateArgs, WhatsAppProvider } from "./provider";

/** Real Meta WhatsApp Cloud API sender. */
export class CloudWhatsAppProvider implements WhatsAppProvider {
  constructor(
    private readonly accessToken: string,
    private readonly defaultPhoneNumberId: string,
    private readonly apiVersion = "v21.0",
  ) {}

  async sendTemplate(args: SendTemplateArgs): Promise<SendResult> {
    const phoneNumberId = args.fromPhoneNumberId || this.defaultPhoneNumberId;
    const url = `https://graph.facebook.com/${this.apiVersion}/${phoneNumberId}/messages`;

    // Body variables -> {{1}},{{2}},... ; each quick-reply button gets a per-message payload.
    const components: unknown[] = [
      {
        type: "body",
        parameters: args.bodyParams.map((text) => ({ type: "text", text })),
      },
      ...args.buttons.map((b) => ({
        type: "button",
        sub_type: "quick_reply",
        index: String(b.index),
        parameters: [{ type: "payload", payload: b.payload }],
      })),
    ];

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: args.toPhone,
        type: "template",
        template: {
          name: args.metaTemplateName,
          language: { code: args.language },
          components,
        },
      }),
    });

    const data = (await res.json()) as {
      messages?: { id: string }[];
      error?: { message: string };
    };

    if (!res.ok || !data.messages?.[0]?.id) {
      throw new Error(
        `WhatsApp send failed (${res.status}): ${data.error?.message ?? JSON.stringify(data)}`,
      );
    }
    return { messageId: data.messages[0].id };
  }
}
