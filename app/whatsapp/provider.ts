// The seam that lets us develop on a mock/sandbox sender and swap in the real
// Meta Cloud API (and later, a number pool) without touching business logic.

export interface QuickReplyButton {
  /** Button index in the approved template (0-based). */
  index: number;
  /** Custom payload returned to us when the customer taps it, e.g. CONFIRM_<id>. */
  payload: string;
}

export interface SendTemplateArgs {
  /** Customer phone in E.164 (no +, e.g. 923001234567). */
  toPhone: string;
  /** Name of the Meta-approved template. */
  metaTemplateName: string;
  /** Template language code, e.g. "en" or "ur". */
  language: string;
  /** Ordered body variables for {{1}}, {{2}}, ... */
  bodyParams: string[];
  /** Per-message payloads for the template's quick-reply buttons. */
  buttons: QuickReplyButton[];
  /** Pool number to send from; provider may fall back to a default. */
  fromPhoneNumberId?: string;
}

export interface SendResult {
  messageId: string;
}

export interface WhatsAppProvider {
  sendTemplate(args: SendTemplateArgs): Promise<SendResult>;
}
