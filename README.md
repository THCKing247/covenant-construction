# Covenant Construction

The public site is a Next.js app. Quote requests are sent with the Postmark HTTP API.

## Contact form environment

Set these in the host (Netlify) environment. Do not commit real tokens.

| Variable | Required | Purpose |
| --- | --- | --- |
| `POSTMARK_SERVER_TOKEN` | Yes | Postmark server API token. Sent as `X-Postmark-Server-Token`. |
| `POSTMARK_FROM_EMAIL` | Yes | Verified Postmark sender on this domain. Use `info@covenantconstruction.group`. |
| `CONTACT_LEAD_TO_EMAIL` | No | Inbox that receives leads. Defaults to `info@covenantconstruction.group`. Comma-separated addresses are allowed. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | No | Overrides the Turnstile site key baked into the contact form. The configured key is `0x4AAAAAAFS0CUwmZoMGGMAM`. |
| `TURNSTILE_SECRET_KEY` | Yes | Cloudflare Turnstile secret for the existing widget. The contact handler rejects quotes until this is set in the host environment. Do not commit it. |
| `TURNSTILE_HOSTNAMES` | No | Comma-separated hostnames accepted from siteverify. Defaults to `covenantconstruction.group` and `www.covenantconstruction.group`. Local development also allows `localhost` and `127.0.0.1`. |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | No | Browser key for address suggestions on the project address field. |

`POSTMARK_FROM_EMAIL` must be a verified sender in Postmark. If the token or from address is missing, the form tells the visitor to call (831) 524-1175 or email info@covenantconstruction.group.

The contact form uses the existing Turnstile widget (`0x4AAAAAAFS0CUwmZoMGGMAM`, action `contact`). Store `TURNSTILE_SECRET_KEY` in Netlify’s environment variables. Do not put the secret in git or in chat. Until that secret is set, quote submissions are rejected. After it is set, redeploy so the server can verify the token. If the site is also served from a Netlify preview hostname, add that hostname to `TURNSTILE_HOSTNAMES`.

### NEXT_PUBLIC_GOOGLE_MAPS_API_KEY

Browser key with Maps JavaScript API and Places API enabled. Restrict the key by HTTP referrer to:

- `https://covenantconstruction.group/*`
- `https://www.covenantconstruction.group/*`
- `http://localhost:3000/*`
- this site’s preview host, if it has one (for example a Netlify subdomain)

The variable is public and is baked in at build time, so the site must be redeployed after it is set. Without the key, the address field stays a normal text box.

### Google reviews

The testimonials section loads the Google rating, review count, and up to five reviews for Covenant Construction of CA in Pismo Beach from Places API (New). The browser calls `/api/google-reviews`. That route holds the API key on the server. Review text, ratings, reviewer names, and profile photos are requested for the response in progress and are not cached or stored. If the key is missing, Google is unavailable, or a request limit is reached, the section links to Google Maps and does not show placeholder reviews.

Set these in Netlify as environment variables scoped to Functions, then redeploy. Mark the API key as a secret. The reviews route reads it when a visitor opens the page, so the value is not baked into the build. A secret that exists only in GitHub does not reach this site.

| Variable | Required | Purpose |
| --- | --- | --- |
| `GOOGLE_PLACES_API_KEY` | Yes, for live reviews | Server-only Places API (New) key. Store it as a Netlify secret available to Functions. Do not put it in a `NEXT_PUBLIC_` variable or a GitHub Actions secret; those do not reach the site. |
| `GOOGLE_PLACE_ID` | No | Place id. Defaults to `ChIJHTUEcS9yo08R8oWqi9-65AM`. |
| `GOOGLE_PLACES_MONTHLY_CAP` | No | Place Details requests this site may make in a Pacific month. Default `900`, leaving room under a 1,000 request allowance. |
| `GOOGLE_PLACES_SHARED_MONTHLY_USAGE` | No | Place Details requests other systems already make on the same Google billing account each month. They are subtracted from the cap. Default `0`. |
| `GOOGLE_PLACES_HOURLY_LIMIT` | No | Persistent hourly limit. Default `60`. |
| `GOOGLE_PLACES_MINUTE_LIMIT` | No | Persistent per-minute limit. Default `10`. |

The counter stores request totals only. On Netlify it lives in Blobs store `google-places-quota`, shared by production and preview deploys. Local `next dev` uses `.data/google-places-quota.json`, which is gitignored. The site build uses Node 20, so `@netlify/blobs` stays on the 10.x release. The address field still uses `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` and is unchanged.

Enable **Places API (New)** for the server key. The public site should keep a privacy policy and terms that include the [Google Maps Platform terms](https://cloud.google.com/maps-platform/terms) and [Google privacy policy](https://policies.google.com/privacy).
