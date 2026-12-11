// Content for the integration pages (/integrations and /integrations/[slug]).
//
// Every fact here repeats the integration's docs page (apps/docs/src/content/docs/
// integrations/*.mdx) and the integrations overview table. Change them together.
// The key permissions come straight from PROVIDER_KEY_ACCESS, the list the
// dashboard's Connect panel shows, so they cannot drift.

import { PROVIDER_KEY_ACCESS, type ProviderKeyAccess } from '@gopaylocal/shared/constants';
import type { IntegrationProvider } from '@gopaylocal/shared/types';

const DOCS = 'https://docs.gopaylocal.com';

export interface CheckoutMethod {
  title: string;
  body: string;
  /** A snippet shown under the body, if there is one. */
  code?: string;
}

export interface IntegrationNote {
  title: string;
  body: string;
  link?: { label: string; href: string };
}

export interface Integration {
  /** URL slug: /integrations/{slug}. */
  slug: string;
  name: string;
  provider: IntegrationProvider;
  /** File name under /logos/wordmarks/. */
  logo: string;
  /** Height (and nudge) that makes the wordmarks look the same size, as on the homepage cards. */
  logoClass: string;
  docsUrl: string;
  /** What GoPayLocal creates, with an article: "a coupon and a promotion code". */
  creates: string;
  /** The thing a buyer enters, plural: "promotion codes". */
  codes: string;
  exampleCode: string;
  /** Only where the docs say what happens on renewals. */
  subscriptions?: string;
  /** The code keeps applying to subscription renewals (the overview's list). */
  renewals: boolean;
  testMode: string;
  productImport: string;
  redemptions: string;
  checkout: CheckoutMethod[];
  notes: IntegrationNote[];
  /** The integrations overview table's row, word for word. */
  overview: { creates: string; testMode: string; productImport: 'Yes' | 'No' };
}

export const integrationList: Integration[] = [
  {
    slug: 'stripe',
    logoClass: 'h-7 sm:h-9',
    renewals: true,
    overview: { creates: 'Coupon + promotion code', testMode: 'Yes (test-mode key)', productImport: 'Yes' },
    name: 'Stripe',
    provider: 'stripe',
    logo: 'stripe',
    docsUrl: `${DOCS}/integrations/stripe/`,
    creates: 'a coupon and a promotion code',
    codes: 'promotion codes',
    exampleCode: 'PPPIN30K7QX',
    subscriptions: 'Coupons are created with duration forever, so the discount stays on every renewal.',
    testMode: 'Yes. Connect a test-mode key and test campaigns create their codes in Stripe test mode.',
    productImport: 'Yes. Import your Stripe products and prices instead of typing them in.',
    redemptions:
      'When you save the key, GoPayLocal creates a webhook endpoint in your Stripe account and counts a redemption when a paid Checkout Session used one of its codes.',
    checkout: [
      {
        title: 'Checkout Sessions',
        body: 'Look up the promotion code and pass its id in `discounts` when your server creates the session. Or create the session with `allow_promotion_codes: true` and let the buyer type it.',
        code: `const { data } = await stripe.promotionCodes.list({
  code, active: true, limit: 1,
});
const session = await stripe.checkout.sessions.create({
  line_items: [{ price: 'price_xxx', quantity: 1 }],
  mode: 'subscription',
  ...(data[0] && {
    discounts: [{ promotion_code: data[0].id }],
  }),
  success_url: 'https://yoursite.com/success',
});`,
      },
      {
        title: 'Payment Links',
        body: 'Turn on promotion codes for the link, then add the code to the URL. Stripe fills it in for the buyer.',
        code: 'https://buy.stripe.com/xxx?prefilled_promo_code=PPPIN30K7QX',
      },
    ],
    notes: [
      {
        title: 'Stripe Managed Payments',
        body: "There is nothing to set in GoPayLocal. Codes are created the same way and the same webhook events arrive. Stripe doesn't yet say outright that promotion codes work on a Managed Payments checkout, so test one discounted purchase in test mode first.",
        link: { label: 'Read the Managed Payments notes', href: `${DOCS}/integrations/stripe/#stripe-managed-payments` },
      },
      {
        title: 'Only letters and digits',
        body: 'Stripe codes can only contain letters and digits, so GoPayLocal codes for Stripe look like PPPIN30K7QX rather than PPP-IN30-K7QX.',
      },
    ],
  },
  {
    slug: 'paddle',
    logoClass: 'h-7 sm:h-8',
    renewals: true,
    overview: { creates: 'Discount', testMode: 'Yes (sandbox key)', productImport: 'Yes' },
    name: 'Paddle',
    provider: 'paddle',
    logo: 'paddle',
    docsUrl: `${DOCS}/integrations/paddle/`,
    creates: 'a discount',
    codes: 'discount codes',
    exampleCode: 'PPPIN30K7QX',
    subscriptions: 'Discounts are created to recur, so they apply for the life of a subscription.',
    testMode: 'Yes. Connect a key from the Paddle sandbox and test campaigns create their discounts there.',
    productImport: 'Yes. Import your Paddle products and prices instead of typing them in.',
    redemptions:
      'When you save the key, GoPayLocal creates a notification destination in your Paddle account and counts a redemption when a transaction completes with one of its discounts.',
    checkout: [
      {
        title: 'Overlay or inline checkout',
        body: 'Pass the code as `discountCode` when you open the Paddle.js checkout, or as `data-discount-code` on an inline checkout.',
        code: `Paddle.Checkout.open({
  items: [{ priceId: 'pri_xxx', quantity: 1 }],
  discountCode: 'PPPIN30K7QX',
});`,
      },
    ],
    notes: [
      {
        title: "Paddle's price overrides",
        body: "Paddle can also set a price per country on a Price. GoPayLocal doesn't create or change those; it works with discount codes.",
      },
      {
        title: 'One discount per transaction',
        body: "A Paddle transaction carries one discount, so a PPP code can't be combined with another discount code.",
      },
    ],
  },
  {
    slug: 'gumroad',
    logoClass: 'h-6 sm:h-7',
    renewals: false,
    overview: { creates: 'Offer code for all products', testMode: 'No', productImport: 'Yes' },
    name: 'Gumroad',
    provider: 'gumroad',
    logo: 'gumroad',
    docsUrl: `${DOCS}/integrations/gumroad/`,
    creates: 'an offer code',
    codes: 'offer codes',
    exampleCode: 'PPP-IN30-K7QX',
    testMode: 'No. Gumroad has no sandbox, so it connects in Live only. Try it with a low-priced product and refund the purchase.',
    productImport: 'Yes. Import your Gumroad products instead of typing them in.',
    redemptions:
      "When you connect, GoPayLocal subscribes to Gumroad's sale notifications and reads each sale back from Gumroad before counting it.",
    checkout: [
      {
        title: 'Discount link',
        body: 'Gumroad applies a code from the product URL: the product link followed by the code.',
        code: 'https://yourname.gumroad.com/l/product/PPP-IN30-K7QX',
      },
      {
        title: 'At checkout',
        body: "Or the buyer copies the code from the banner and enters it at Gumroad's checkout.",
      },
    ],
    notes: [
      {
        title: "Gumroad's own PPP setting",
        body: 'Gumroad has a PPP setting on each product. Turn it off on the products GoPayLocal covers, or the two discounts may stack.',
      },
      {
        title: 'One code for every product',
        body: "Each code is a universal offer code, so it works on all your products. Gumroad refuses a code that would take a product below Gumroad's minimum price; visitors from that country then see no banner.",
      },
    ],
  },
  {
    slug: 'chargebee',
    logoClass: 'h-6 sm:h-7',
    renewals: true,
    overview: { creates: 'Coupon', testMode: 'Yes (test site)', productImport: 'No' },
    name: 'Chargebee',
    provider: 'chargebee',
    logo: 'chargebee',
    docsUrl: `${DOCS}/integrations/chargebee/`,
    creates: 'a coupon',
    codes: 'coupons',
    exampleCode: 'PPP-IN30-K7QX',
    subscriptions: 'Coupons are created with duration forever, so they apply to every invoice, not just the first.',
    testMode: 'Yes. Connect the key of your Chargebee test site and test campaigns create their coupons there.',
    productImport: 'No. Add your products in GoPayLocal by hand.',
    redemptions:
      'When you connect, GoPayLocal creates a webhook on your site for successful payments, protected with a username and password it generates.',
    checkout: [
      {
        title: 'Hosted checkout',
        body: 'Pass the code in `coupon_ids` when your server creates the hosted checkout page. Customers can also enter it themselves.',
        code: `subscription_items[item_price_id][0]=pro-USD-monthly
subscription_items[quantity][0]=1
coupon_ids[0]=PPP-IN30-K7QX`,
      },
    ],
    notes: [
      {
        title: 'Product Catalog 2.0',
        body: 'GoPayLocal works with Chargebee sites on Product Catalog 2.0.',
      },
    ],
  },
  {
    slug: 'dodo-payments',
    logoClass: 'h-7 sm:h-9 -translate-x-3',
    renewals: false,
    overview: { creates: 'Discount code', testMode: 'Yes (test-mode key)', productImport: 'Yes' },
    name: 'Dodo Payments',
    provider: 'dodopayments',
    logo: 'dodo',
    docsUrl: `${DOCS}/integrations/dodo-payments/`,
    creates: 'a discount code',
    codes: 'discount codes',
    exampleCode: 'PPP-IN30-K7QX',
    testMode: 'Yes. Connect a test-mode key and test campaigns create their codes in Dodo test mode.',
    productImport: 'Yes. Import your Dodo products instead of typing them in.',
    redemptions:
      "When you connect, GoPayLocal creates a webhook in Dodo for successful payments, checked with Dodo's signing secret.",
    checkout: [
      {
        title: 'Checkout Sessions',
        body: 'Pass the code in `discount_codes` when your server creates the session. On a static payment link the buyer enters it.',
        code: `POST /checkouts
{
  "product_cart": [{ "product_id": "prod_xxx", "quantity": 1 }],
  "discount_codes": ["PPP-IN30-K7QX"]
}`,
      },
    ],
    notes: [
      {
        title: 'Or let Dodo charge the country price',
        body: "A campaign can skip codes entirely. GoPayLocal writes one Localized Pricing rule per country on your Dodo product, and Dodo charges that price to buyers from that country. The banner only shows a price Dodo charges. GoPayLocal's own Pro plan is priced this way.",
        link: { label: 'Dodo Payments and GoPayLocal compared', href: '/vs/dodo-payments' },
      },
      {
        title: "Dodo's own pricing settings",
        body: "Leave Dodo's Purchasing Power Parity and Charm Pricing off on the products your campaigns cover. PPP would take a second discount, and Charm Pricing would round the price so checkout no longer matches the banner.",
      },
    ],
  },
  {
    slug: 'polar',
    logoClass: 'h-7 sm:h-9',
    renewals: true,
    overview: { creates: 'Discount', testMode: 'Yes (sandbox)', productImport: 'No' },
    name: 'Polar',
    provider: 'polar',
    logo: 'polar',
    docsUrl: `${DOCS}/integrations/polar/`,
    creates: 'a discount',
    codes: 'discount codes',
    exampleCode: 'PPPIN30K7QX',
    subscriptions: 'Discounts are created with duration forever, so they apply to every renewal.',
    testMode: 'Yes. Connect a token from the Polar sandbox and test campaigns create their discounts there.',
    productImport: 'No. Add your products in GoPayLocal by hand.',
    redemptions:
      'When you connect, GoPayLocal creates a webhook in your Polar organization for paid orders, checked with its signing secret.',
    checkout: [
      {
        title: 'At checkout',
        body: "The buyer copies the code from the banner and enters it on Polar's checkout. Polar's checkout API applies a discount by its id, not its code, so the code can't be passed in for them.",
      },
    ],
    notes: [
      {
        title: 'An organization token',
        body: "Polar needs an organization access token (`polar_oat_…`). A personal access token doesn't work.",
      },
    ],
  },
  {
    slug: 'whop',
    logoClass: 'h-5 sm:h-6',
    renewals: false,
    overview: { creates: 'Promo code', testMode: 'Yes (sandbox)', productImport: 'No' },
    name: 'Whop',
    provider: 'whop',
    logo: 'whop',
    docsUrl: `${DOCS}/integrations/whop/`,
    creates: 'a promo code',
    codes: 'promo codes',
    exampleCode: 'GPL_PPP-IN30-K7QX',
    testMode: 'Yes. Connect a key from the Whop sandbox and test campaigns create their codes there.',
    productImport: 'No. Add your products in GoPayLocal by hand.',
    redemptions:
      'When you connect, GoPayLocal creates a webhook in your Whop account for successful payments, checked with its signing secret.',
    checkout: [
      {
        title: 'At checkout',
        body: "The buyer copies the code from the banner and enters it on Whop's checkout. Whop's checkout API has no field for a promo code.",
      },
    ],
    notes: [
      {
        title: 'Codes start with GPL_',
        body: "Whop promo codes can't carry metadata, so the prefix is how GoPayLocal recognises its own codes. The banner shows the code as Whop stored it.",
      },
    ],
  },
  {
    slug: 'creem',
    logoClass: 'h-6 sm:h-7',
    renewals: true,
    overview: { creates: 'Discount', testMode: 'Yes (test-mode key)', productImport: 'Yes' },
    name: 'Creem',
    provider: 'creem',
    logo: 'creem',
    docsUrl: `${DOCS}/integrations/creem/`,
    creates: 'a discount code',
    codes: 'discount codes',
    exampleCode: 'PPPIN30K7QX',
    subscriptions: 'Discounts are created with duration forever, so they apply to every payment, not only the first.',
    testMode: 'Yes. Connect a test-mode key and test campaigns create their codes in Creem test mode.',
    productImport: 'Yes. Import your Creem products instead of typing them in.',
    redemptions:
      'When you connect, GoPayLocal registers a webhook endpoint in your store, verifies every delivery and counts each order once.',
    checkout: [
      {
        title: 'Checkout sessions',
        body: 'Send the code as `discount_code` when your server creates the session.',
      },
      {
        title: 'Payment links',
        body: 'Add the code to the link.',
        code: '?discount_code=PPPIN30K7QX',
      },
    ],
    notes: [
      {
        title: 'Products added later',
        body: "Creem discounts list the products they apply to and can't be edited, so a code covers the products that were active when it was created.",
      },
    ],
  },
  {
    slug: 'woocommerce',
    logoClass: 'h-6 sm:h-7',
    renewals: false,
    overview: { creates: 'Coupon', testMode: 'No', productImport: 'Yes' },
    name: 'WooCommerce',
    provider: 'woocommerce',
    logo: 'woocommerce',
    docsUrl: `${DOCS}/integrations/woocommerce/`,
    creates: 'a coupon',
    codes: 'coupons',
    exampleCode: 'PPP-IN30-K7QX',
    subscriptions: 'With WooCommerce Subscriptions, a standard coupon discounts the first payment only. Renewals are full price.',
    testMode: 'No. Every coupon is a real coupon in your store. Connect a staging copy of the store if you have one.',
    productImport: 'Yes. GoPayLocal reads your products and store currency.',
    redemptions:
      'When you connect, GoPayLocal creates two webhooks in your store and counts an order once it is Processing or Completed.',
    checkout: [
      {
        title: 'Coupon field',
        body: 'The buyer copies the code from the banner and enters it in the coupon field on your cart or checkout page.',
      },
      {
        title: 'Checkout link',
        body: 'On WooCommerce 10.0 or later, a checkout link adds the product, applies the coupon and opens checkout.',
        code: 'https://shop.example.com/checkout-link/?products=123:1&coupon=PPP-IN30-K7QX',
      },
    ],
    notes: [
      {
        title: 'What your store needs',
        body: 'WooCommerce 3.5 or later on WordPress 4.4 or later, pretty permalinks, and HTTPS on a public address.',
      },
      {
        title: 'Individual use',
        body: "Coupons are created for individual use, so a PPP coupon can't be combined with your other coupons.",
      },
    ],
  },
];

export const integrationsBySlug = Object.fromEntries(integrationList.map((i) => [i.slug, i])) as Record<string, Integration>;

export const keyAccess = (integration: Integration): ProviderKeyAccess => PROVIDER_KEY_ACCESS[integration.provider];

/** Countries in the example price row: no discount, then three different ones under the defaults. */
export const EXAMPLE_COUNTRIES = [
  { code: 'US', name: 'United States' },
  { code: 'ES', name: 'Spain' },
  { code: 'PL', name: 'Poland' },
  { code: 'IN', name: 'India' },
] as const;

export const EXAMPLE_PRICE_USD = 49;

/** Splits text on backticks so `names` can be set as code. */
export const codeParts = (text: string) =>
  text.split('`').map((part, index) => ({ text: part, code: index % 2 === 1 })).filter((part) => part.text !== '');
