# Plugins

Code that connects a merchant's site or payment account to GoPayLocal from inside
another platform. MIT, like `packages/` (see [LICENSING.md](../LICENSING.md)).

| Folder | What it does |
|---|---|
| [`wordpress/`](wordpress/) | WordPress plugin: the banner on every page, and the visitor's code applied in the WooCommerce cart |
| [`stripe-app/`](stripe-app/) | Stripe app: installs with a restricted key that has exactly the permissions GoPayLocal uses, to paste into GoPayLocal |
| [`framer/`](framer/) | Framer plugin: adds the banner script to a Framer site without pasting custom code |

None of them is part of the pnpm workspace. The Stripe app and the Framer plugin
use npm with their own lockfiles; the WordPress plugin is PHP with no build step.
The [Plugins workflow](../.github/workflows/plugins.yml) checks all three when
something in this folder changes.

They all add the same thing GoPayLocal's docs tell people to paste: the banner
script tag, or a key for an integration. Keep them in step with
[`banner/installation`](../apps/docs/src/content/docs/banner/installation.mdx) and
`PROVIDER_KEY_ACCESS` (`packages/shared/src/constants/provider-key-access.ts`); a
test in `apps/api/src/provider-key-access.test.ts` checks the Stripe app's
permissions against it.
