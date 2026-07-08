# WhatsApp COD Order Confirmation — MVP Build Spec

**Working name:** whatsapp-order-confirm
**Goal:** A Shopify app that confirms COD orders over WhatsApp, using *our* shared
number pool — so merchants need **zero Meta/WhatsApp setup** and integrate in under 5 minutes.

---

## 1. Scope (v1)

The thinnest end-to-end loop, nothing more:

1. Merchant installs the app (OAuth) → we store shop + offline token.
2. App listens to `orders/create`; processes **COD orders only**.
3. We render one **pre-approved template** (variables: customer name, order #, brand)
   and send it from the brand's assigned pool number, with quick-reply buttons
   **[Confirm] [Cancel]**.
4. Customer taps a button → Meta inbound webhook → we **tag the order** in Shopify
   (`WA-Confirmed` / `WA-Cancelled`).
5. One embedded dashboard screen: connection status, confirmed/cancelled counts,
   template + language picker with live preview.

**Deferred (later phases):** no-response reminders, number-pool auto-balancing,
quality monitoring, ops panel, custom template builder, billing, multi-country.

## 2. Architecture

```
Shopify  --orders/create-->  [Shopify webhook route]  --> ConfirmationService.send()
                                                              |
                                                       WhatsAppProvider (mock | cloud)
                                                              |
Customer taps button --> Meta --> [WhatsApp webhook route] --> ConfirmationService.handleReply()
                                                              |
                                                  Shopify Admin API: tagsAdd
```

- **Web app:** Remix (Node) — Shopify's official template.
- **DB:** Postgres via Prisma.
- **WhatsApp:** official Cloud API behind a `WhatsAppProvider` interface.
  `mock` provider for dev; `cloud` provider for the real Meta API. Swap via env.
- **Sender abstraction** is the key seam: build/test on Meta's free **sandbox test
  number** now, swap in verified pool numbers once Meta verification (Phase 0) clears —
  config change, not a rewrite.

## 3. Data model (Prisma)

- **Session** — required by `@shopify/shopify-app-session-storage-prisma`.
- **ShopSettings** — per shop: `templateKey`, `language`, `codGatewayMatch`,
  `whatsappPhoneNumberId` (assigned pool number; defaults to env for MVP), `enabled`.
- **Confirmation** — one row per order message: `shopDomain`, `orderId`, `orderName`,
  `customerName`, `customerPhone`, `status` (PENDING/SENT/CONFIRMED/CANCELLED/
  NO_RESPONSE/FAILED), `templateKey`, `language`, `waMessageId`, `sentAt`, `respondedAt`.

## 4. Reply matching

We send each quick-reply button with a custom payload `CONFIRM_<confirmationId>` /
`CANCEL_<confirmationId>`. On tap, Meta returns that exact payload in the inbound
webhook → we look up the Confirmation by id → no phone-number guessing, no cross-brand
mix-ups (handles the same customer ordering from two brands on one pool number).

## 5. COD detection

Order is COD if any `payment_gateway_names` entry matches `ShopSettings.codGatewayMatch`
(regex, default `cash on delivery|cod`). Configurable per shop because gateway labels vary.

## 6. Templates

Real copy lives in **Meta-approved templates** (utility category). Our app only sends
`templateName + language + ordered variables + button payloads`. The in-app "catalog"
maps our keys → Meta template name + a preview string (for the dashboard) + a function
that builds the ordered body variables from an order. Merchant customization in v1 =
pick template style + language + the branding variables (instant, no Meta wait).

## 7. Endpoints / routes

| Route | Purpose |
|-------|---------|
| `/auth/*` | Shopify OAuth (template-provided) |
| `/app` + `/app/_index` | Embedded dashboard |
| `/webhooks` | Shopify webhooks: `ORDERS_CREATE`, `APP_UNINSTALLED`, GDPR topics |
| `/webhooks/whatsapp` | Meta webhook: GET verify challenge + POST inbound buttons |

## 8. Required config (env)

`SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SCOPES=read_orders,write_orders`,
`SHOPIFY_APP_URL`, `DATABASE_URL`, `WHATSAPP_PROVIDER=mock|cloud`,
`WA_PHONE_NUMBER_ID`, `WA_ACCESS_TOKEN`, `WA_API_VERSION`, `WHATSAPP_VERIFY_TOKEN`,
`WA_APP_SECRET`, `DEFAULT_COD_MATCH`.

## 9. Phase 0 dependency (parallel, non-blocking for dev)

Meta Business account → Tech Provider status → verified WABA → 2–3 numbers →
approved EN/UR utility templates. Start now; it's the slowest external dependency.
Dev proceeds on the sandbox test number in the meantime.
