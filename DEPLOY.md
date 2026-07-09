# Deploy runbook — Vercel + GitHub + shared Meta app

This app goes live on **Vercel** (deployed from **GitHub**), reuses the **CRM's Supabase
Postgres**, and shares the **published Meta app** with the CRM. Because a Meta app has
only one webhook callback URL (already pointed at the CRM/Supabase backend), inbound
WhatsApp events reach us via a **relay**: the Supabase backend forwards a copy of each
event to our `/webhooks/whatsapp`.

> Why responses weren't getting tagged before: the previously linked Meta app was
> unpublished, so Meta wasn't delivering inbound button taps to it — `handleButtonReply`
> never ran, so orders never got `WA-Confirmed`/`WA-Cancelled` tags. Routing inbound
> events from the published app (via the relay) fixes this.

---

## 1. GitHub repo

`origin` currently points at the Shopify template. Point it at your own repo and push:

```bash
git remote set-url origin https://github.com/<you>/whatsapp-order-confirm.git
git push -u origin main   # (or push the feature branch, open a PR, then merge)
```

## 2. Database (reuse Supabase Postgres, isolated schema)

In the Supabase project, get **two** connection strings (Project → Settings → Database):

- **Transaction pooler** (host `...pooler...`, port `6543`) → `DATABASE_URL`
  Append `?pgbouncer=true&connection_limit=1&schema=whatsapp_confirm`
- **Direct connection** (port `5432`) → `DIRECT_URL`
  Append `?schema=whatsapp_confirm`

The `schema=whatsapp_confirm` keeps our `Session`/`ShopSettings`/`Confirmation` tables in
their own namespace, away from the CRM's tables. `prisma db push` (run by `vercel-build`)
creates the schema and tables; it only touches models in `prisma/schema.prisma`.

> First push safety: run it once yourself against the DB and read the plan before Vercel
> does it automatically —
> `DATABASE_URL=... DIRECT_URL=... npx prisma db push` — confirm it only *creates* our
> three tables and nothing about existing CRM tables.

## 3. Vercel project + env vars

Import the GitHub repo in Vercel (Framework preset: **Remix**; build command is the
repo's `vercel-build`, which runs `prisma generate && prisma db push && remix vite:build`).

Set these Environment Variables (Production):

| Var | Value |
|-----|-------|
| `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET` | from Shopify Partners → your app |
| `SCOPES` | `read_orders,write_orders` |
| `SHOPIFY_APP_URL` | your Vercel prod URL (set after first deploy — see step 4) |
| `DATABASE_URL` / `DIRECT_URL` | from step 2 |
| `WHATSAPP_PROVIDER` | `cloud` |
| `WA_API_VERSION` | `v21.0` |
| `WA_PHONE_NUMBER_ID` | phone number ID of the **published** app's number |
| `WA_ACCESS_TOKEN` | permanent/system-user token of the **published** app |
| `WA_APP_SECRET` | the published Meta app's App Secret |
| `RELAY_SHARED_SECRET` | long random string; also set in the Supabase forwarder (step 6) |
| `WHATSAPP_VERIFY_TOKEN` | only needed if Meta ever points at us directly |
| `DEFAULT_COD_MATCH` | `cash on delivery|cod` (optional) |
| `DEFAULT_COUNTRY_CODE` | `92` (optional) |

## 4. Wire the Shopify app to the Vercel URL

First Vercel deploy gives you a production URL (e.g. `https://your-app.vercel.app`). Then:

1. Set `SHOPIFY_APP_URL` in Vercel to that URL and redeploy.
2. Update `shopify.app.toml`: `application_url` and `[auth].redirect_urls` to the Vercel
   URL, then run `npm run deploy` (`shopify app deploy`) to push app config + register the
   Shopify webhooks (`orders/create`, `app/uninstalled`, `app/scopes_update`) against the
   Vercel domain.
3. Reinstall the app on the dev/prod store so the offline token is stored.

## 5. Meta templates (published app's WABA)

The app sends templates named `cod_confirm_simple_{en,ur}`, `cod_confirm_friendly_{en,ur}`,
`cod_confirm_detailed_{en,ur}` (see `app/services/templates.ts`). These must exist and be
**approved (utility category)** in the **published app's WABA**, each with body vars in the
order `[customerName, productName, orderName]` and two quick-reply buttons `Confirm`,
`Cancel` (indexes 0 and 1). Create/approve them there before switching a store live.

## 6. Supabase → our webhook relay (the CRM side)

In the Supabase backend's existing WhatsApp inbound handler, forward a copy of every event
to our app. Forward the **raw body**; we filter to `CONFIRM_<id>` / `CANCEL_<id>` button
payloads and ignore everything else (so the CRM's own messages are unaffected).

Set two secrets in the Supabase project:
`SHOPIFY_APP_RELAY_URL = https://your-app.vercel.app/webhooks/whatsapp` and
`RELAY_SHARED_SECRET = <same value as in Vercel>`.

**Supabase Edge Function (Deno):**

```ts
const RELAY_URL = Deno.env.get("SHOPIFY_APP_RELAY_URL")!;
const RELAY_SECRET = Deno.env.get("RELAY_SHARED_SECRET")!;

async function relayToShopifyApp(rawBody: string) {
  try {
    await fetch(RELAY_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-relay-secret": RELAY_SECRET },
      body: rawBody,
    });
  } catch (err) {
    console.error("[relay] forward to shopify app failed:", err); // never break the CRM path
  }
}

// Inside your POST handler, after reading the raw body and BEFORE returning 200 to Meta:
const raw = await req.text();
// ... existing CRM verification + processing using `raw` ...
EdgeRuntime.waitUntil(relayToShopifyApp(raw)); // fire-and-forget; keeps Meta's 200 fast
```

**Node/Express equivalent:**

```js
function relayToShopifyApp(rawBody) {
  return fetch(process.env.SHOPIFY_APP_RELAY_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "x-relay-secret": process.env.RELAY_SHARED_SECRET },
    body: rawBody,
  }).catch((err) => console.error("[relay] forward failed:", err));
}
// app.post("/whatsapp", (req, res) => { const raw = req.rawBody; relayToShopifyApp(raw); /* ...CRM... */ res.sendStatus(200); })
```

> Auth: our endpoint accepts the relay when `x-relay-secret` matches `RELAY_SHARED_SECRET`.
> If instead you forward the **byte-exact** original body *and* the original
> `x-hub-signature-256` header, it also validates via `WA_APP_SECRET` — but the shared
> secret is simpler and survives re-serialization.

## 7. Verify live

- [ ] `prisma db push` created the three tables in `whatsapp_confirm` schema, CRM untouched.
- [ ] App installs on the store (OAuth completes on the Vercel URL).
- [ ] Place a COD test order → a template message is sent from the published number; a
      `Confirmation` row goes `SENT` (check the dashboard "Sent" count).
- [ ] Tap **Confirm** in WhatsApp → CRM still logs it AND the Shopify order gets the
      `WA-Confirmed` tag; the row flips to `CONFIRMED`.
- [ ] Repeat with **Cancel** → `WA-Cancelled` tag, row `CANCELLED`.
