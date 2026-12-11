# Roadmap

Two lists. **Not built yet** is a statement about the code today: each item has been
checked against it, and the README and the docs do not describe these as available.
**Under consideration** is ideas, with no promise and no date.

## Not built yet

- **Checkout links with the discount already applied.** The banner shows the visitor a
  code. "Auto-apply" means your own checkout applies that code, using the SDK; GoPayLocal
  does not create hosted checkout links, and a campaign's `auto_apply` delivery setting
  does not change what the banner serves. The one way to skip codes today is a Dodo
  Payments campaign set to country prices at Dodo (`provider_price`), where Dodo charges
  each country's price by billing country.
- **Per-country percentages in the campaign form.** A Custom campaign's own percentage
  for each country (`discountOverrides`) can be set only through the API; the form saves
  the campaign without them.
- **Separate live and test API keys.** A key has no environment. Test mode is a setting
  on products and campaigns.
- **Analytics filters.** Analytics come as an overview and as breakdowns by country and
  by campaign over a date range. They cannot be narrowed to one campaign or country, and
  there is no Test view: banner events are recorded as Live.
- **A country override for testing.** The visitor's country comes only from Cloudflare
  (`request.cf.country`); no query parameter or header changes it.
- **Outgoing webhooks.** GoPayLocal receives webhooks from your payment platform; it
  sends none to you.
- **Whop checkout links that fill in the code.** Whop's API reference has no parameter for
  it (`promoCode` appears only in a Whop blog post), so the docs tell Whop customers to type
  the code.
- **End-to-end browser tests in CI.** The Playwright suite in `e2e/` covers signing in
  and connecting Dodo Payments in test mode, and runs only locally against a full local
  stack.

## Under consideration

- A/B tests with a control arm that shows no discount, and a lift figure in the results.
  Today an experiment compares two discount campaigns.
- A/B tests limited to some countries. Today an experiment splits all of a product's
  visitors.
- Banner dismissals in analytics. The banner reports them, but only impressions, clicks
  and code copies are stored.
- Holiday deals for some countries only, and a deal added on top of a country's
  discount. Today a deal applies to every country, and a visitor is offered the larger of
  the deal and their country's discount.
- Holiday deals whose percentage changes from day to day, and a countdown in the banner.
  Today a deal has one percentage, and its message can name its last day.

Have a suggestion? Open an issue so it can be discussed before anyone writes code.
