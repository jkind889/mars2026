# Developer Setup and Verification

## Application root

Commands run from the nested application directory:

```bash
cd mars2026
npm install
npm run dev
```

The development server uses the normal Next.js address,
`http://localhost:3000`. The repository does not pin a Node.js version, so use a
Node release supported by the installed Next.js version.

## Environment variables

Store local values in `mars2026/.env.local`. Do not commit secret values.

| Variable | Visibility | Required by |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | All Supabase clients and the poster importer |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Browser auth, server rendering, and session proxy |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret, server only | Checkout writes, webhooks, and poster import |
| `STRIPE_SECRET_KEY` | Secret, server only | Checkout Session/customer operations and webhook reconciliation |
| `STRIPE_WEBHOOK_SECRET` | Secret, server only | Signature verification at `/api/stripe/webhook` |
| `STRIPE_SHIPPING_RATE_ID` | Server configuration | The single shipping option attached to Checkout Sessions |
| `SITE_URL` | Server configuration | Canonical success and cancel URL origin; recommended in every environment |
| `VERCEL_URL` | Platform-provided | Fallback origin and metadata base on Vercel |

`SITE_URL` must be an absolute HTTP or HTTPS URL. Checkout falls back to
`https://${VERCEL_URL}` and then the request origin when it is absent.

## External prerequisites

Before the full app can run, provision:

- the Supabase tables, relationships, function, RLS policies, and storage bucket
  described in the [Supabase data contract](supabase-data-contract.md);
- Supabase Auth redirect URLs for the application origin, account-order page,
  and password-update page;
- Stripe secret credentials, a shipping rate, and a webhook endpoint described
  in [Stripe integration and webhooks](stripe-integration.md).

The repository has no migrations, so `npm install` does not create the database.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production build and run framework/type checks |
| `npm start` | Serve an existing production build |
| `npm run lint` | Run ESLint over the application |
| `npm test` | Run Node tests for auth redirects and checkout helpers |
| `npm run import:posters` | Import `data/posters.json` into Supabase |

## Verification by change type

- UI or route changes: run `npm run lint` and `npm run build`, then exercise the
  relevant route in a browser.
- Checkout/security helper changes: also run `npm test`.
- Stripe/webhook changes: send a signed test event and confirm the expected
  database transition; unit tests do not currently cover the route handler.
- Catalog/import changes: use a non-production Supabase project first and verify
  the uploaded object plus poster and variant rows.

## Known verification gaps

Tests currently cover pure validation, idempotency identifiers, return-path
sanitization, checkout status mapping, polling delays, and cart subtraction.
There are no repository-owned integration tests for Supabase policies, the
checkout RPC, Stripe Session creation, webhook delivery, or page rendering.

## Storefront performance audit

Build the app and start it locally in production mode. Run the following
from the application directory in another terminal. The temporary directory
keeps the audit tools out of the storefront dependencies.

```sh
audit_dir=$(mktemp -d)
cp scripts/audit-storefront.mjs "$audit_dir/"
npm install --prefix "$audit_dir" playwright
"$audit_dir/node_modules/.bin/playwright" install chromium
node "$audit_dir/audit-storefront.mjs" 3000 vvon-ii
```

Supply the local port and an active poster slug. Set `CHROMIUM_PATH` to use
an existing Chromium executable. Compare builds with the same browser,
catalog and viewport. Each route gets a fresh signed-out context and a
2.5-second sampling window after its first visible result. HTML bytes are
decoded, JavaScript bytes are encoded, and route requests count Next.js
`_rsc` resource entries. Counts can vary with network and browser scheduling.

With the 73-poster catalog, the integration baseline (`b41dffb`) and the
first refactor measured as follows in local Chromium.

| Measurement | Before | After |
| --- | ---: | ---: |
| Mobile wall JavaScript bytes | 276,973 | 214,765 |
| Mobile wall DOM elements | 404 | 229 |
| Mobile direct poster image requests | 29 | 2 |
| Desktop direct poster image requests | 36 | 2 |
| Desktop archive list route requests | 151 | 20 |
| Archive list HTML bytes | 153,128 | 132,218 |

A direct poster should have zero wall tiles and archive thumbnails until
the visitor opens a gallery. After visiting both galleries, manually check
that back navigation preserves wall zoom, pan, archive search and scroll.
Resource counts measure work performed. Use repeated traces on target
devices to assess real-world load time.
