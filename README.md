# WhatsApp COD Order Confirmation (Shopify app)

Confirm COD orders over WhatsApp from a **shared number pool** — merchants need zero
Meta/WhatsApp setup and integrate in under 5 minutes. Built on Shopify's official Remix
app template. See [SPEC.md](SPEC.md) for the full design.

## The flow
`orders/create` (COD only) → send an approved WhatsApp template with **[Confirm] [Cancel]**
buttons → customer taps → inbound webhook → order tagged `WA-Confirmed` / `WA-Cancelled`
in Shopify. Each button carries a `CONFIRM_<id>` / `CANCEL_<id>` payload so replies match
exactly — even when several brands share one number.

## Product code (on top of the template)
| Path | Role |
|------|------|
| `app/whatsapp/` | Provider seam: `mock` (dev, no Meta) ↔ `cloud` (Meta Cloud API) |
| `app/services/templates.ts` | Template catalog (3 styles × EN/UR) + live preview |
| `app/services/confirmation.ts` | Core: send on order, handle reply, tag order |
| `app/lib/cod.ts` | COD detection + phone/name extraction |
| `app/routes/webhooks.orders.create.tsx` | Shopify order webhook |
| `app/routes/webhooks.whatsapp.tsx` | Meta webhook (verify + signed inbound buttons) |
| `app/routes/app._index.tsx` | Dashboard: status, counts, template/language picker |

## Run it

```bash
npm install
cp .env.example .env                  # mock provider needs nothing filled in
npx prisma migrate dev --name init    # creates the SQLite dev.sqlite + client
npm run typecheck                     # optional: type-check the whole app
```

Then, with a Shopify Partner account + dev store:
```bash
npm run dev          # `shopify app dev` — tunnels, injects env, installs the app
```
With `WHATSAPP_PROVIDER=mock`, outbound messages are logged to the console (no Meta
needed). Simulate a customer reply by POSTing a button payload to `/webhooks/whatsapp`.

No Partner account yet? You can still confirm the code compiles and bundles:
```bash
npm run build
```

## Go live on WhatsApp
Set `WHATSAPP_PROVIDER=cloud` + the `WA_*` vars, and point your Meta app's webhook at
`https://<host>/webhooks/whatsapp` using `WHATSAPP_VERIFY_TOKEN`. Start on the sandbox
test number; swap in pool numbers after Meta verification (Phase 0 in SPEC.md).

## Status & next
MVP: single number from env; no reminders, billing, or pool-balancing yet (SPEC.md §1).
Before app-store submission, enable the GDPR compliance webhooks (commented in
`shopify.app.toml`) and add their routes.
