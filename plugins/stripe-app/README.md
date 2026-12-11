# GoPayLocal for Stripe

A [Stripe app](https://docs.stripe.com/stripe-apps) that uses
[restricted API key authentication](https://docs.stripe.com/stripe-apps/api-authentication/rak):
installing it creates a restricted key with exactly the permissions in
[`stripe-app.json`](stripe-app.json), and the merchant pastes that key into
GoPayLocal (**Integrations > Stripe > Connect**) instead of building one by hand.
GoPayLocal uses it like any other restricted key, so the API needs no change.

The app has one view, the settings page Stripe opens after install. It explains
where to paste the key and what each permission is for. It makes no network
requests.

The permissions are the ones `PROVIDER_KEY_ACCESS.stripe` lists
(`packages/shared/src/constants/provider-key-access.ts`):

| Manifest permission | Restricted key form |
|---|---|
| `product_read` | Products: Read |
| `plan_read` | Prices: Read |
| `coupon_write` | Coupons: Write |
| `promotion_code_write` | Promotion Codes: Write |
| `webhook_write` | Webhook Endpoints: Write |

`apps/api/src/provider-key-access.test.ts` fails if the manifest and that list
drift apart. Stripe's [permissions reference](https://docs.stripe.com/stripe-apps/reference/permissions)
lists `promotion_code_write`; the Stripe CLI's apps plugin (1.30.0) doesn't know
it yet, so `stripe apps grant permission promotion_code_write` refuses it. Edit the
manifest by hand.

## Develop

```sh
cd plugins/stripe-app
npm ci
npm run lint && npm run typecheck && npm test
```

To see it in a Stripe account, you need the [Stripe CLI](https://docs.stripe.com/stripe-cli)
with its apps plugin (`stripe plugin install apps`), signed in to that account:
`stripe apps start` previews the view, `stripe apps upload` uploads a version.
A Stripe account can publish one app, and the `id` in the manifest can't be
changed after the first upload.

## Listing

The marketplace listing (name, icon, screenshots, pricing, support) is filled in
on Stripe's side. The icon is [`icon.png`](icon.png), 300×300. A public app's name
may not contain "Stripe", "app", "free" or "paid".
