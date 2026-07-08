import type { SendResult, SendTemplateArgs, WhatsAppProvider } from "./provider";

/** Logs instead of sending. Use for local dev with WHATSAPP_PROVIDER=mock. */
export class MockWhatsAppProvider implements WhatsAppProvider {
  async sendTemplate(args: SendTemplateArgs): Promise<SendResult> {
    const messageId = `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    console.log("[whatsapp:mock] sendTemplate", {
      to: args.toPhone,
      template: `${args.metaTemplateName} (${args.language})`,
      bodyParams: args.bodyParams,
      buttons: args.buttons,
      messageId,
    });
    return { messageId };
  }
}
