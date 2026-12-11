=== GoPayLocal ===
Tags: purchasing power parity, ppp, regional pricing, discount, woocommerce
Tested up to: 7.2
Stable tag: 1.0.0
License: MIT
License URI: https://opensource.org/license/mit

Show each visitor the discount for their country (purchasing power parity pricing), and apply the code in the WooCommerce cart.

== Description ==

GoPayLocal shows visitors from countries with lower purchasing power a discount for their country, with a code for your checkout. This plugin connects your WordPress site to it: enter your public key, and the banner shows on every page.

You set the discounts in GoPayLocal: from each country's purchasing power, by groups of countries, or per country. The banner shows the code only when GoPayLocal created it at your payment platform: Stripe, Paddle, Gumroad, Chargebee, Dodo Payments, Polar, Whop, Creem or WooCommerce.

On a WooCommerce store, the plugin can also apply the code in the cart for the visitor, so they don't copy and paste it.

* **One setting to start.** Paste your public key. Add a product id if you sell more than one product.
* **Applies the code in the WooCommerce cart.** Only coupons GoPayLocal created in your store, never over a coupon the customer entered, and not again after they remove it.
* **No browser storage, if you prefer.** One checkbox, and the banner keeps nothing in visitors' browsers.
* **Self-hosted GoPayLocal works too.** GoPayLocal is open source; point the plugin at your own API address.

You need a GoPayLocal account (it has a free plan) or your own GoPayLocal server. The plugin is open source: [github.com/RayLabsHQ/gopaylocal](https://github.com/RayLabsHQ/gopaylocal/tree/main/plugins/wordpress).

== External services ==

This plugin loads the GoPayLocal banner script from the GoPayLocal API (`https://api.gopaylocal.com`, or the address you enter for a self-hosted server). Nothing is loaded until you enter a public key.

On each page view, the visitor's browser downloads the script, then asks the API for the discount for the visitor's country. That request sends:

* your public key and the product id you entered
* a random visitor id kept in the visitor's browser, used to keep a visitor in the same A/B test variant (not sent with "Store nothing in visitors' browsers")
* what any browser request carries: the visitor's IP address, user agent, and the address of your page

GoPayLocal uses the IP address to work out the visitor's country, to detect VPNs and proxies, and to limit abusive traffic. It doesn't store visitors' IP addresses or the visitor id. When the visitor clicks the banner or copies the code, the script reports that event, and GoPayLocal stores counts per country and day.

The plugin itself sends nothing from your server to GoPayLocal.

* Terms of service: [https://gopaylocal.com/legal/terms](https://gopaylocal.com/legal/terms)
* Privacy policy: [https://gopaylocal.com/legal/privacy](https://gopaylocal.com/legal/privacy)

== Installation ==

1. Install and activate the plugin.
2. In GoPayLocal, create a campaign for your product. Its page shows your public key (`gpl_pk_…`) and product id.
3. In WordPress, go to **Settings > GoPayLocal**, paste the public key, and the product id if you sell more than one product. Save.

For the banner to show codes on a WooCommerce store, connect the store in the GoPayLocal dashboard under **Integrations > WooCommerce**. The plugin's settings page shows the store address to use and links to WooCommerce's REST API key form.

== Frequently Asked Questions ==

= Where do I find my public key? =

In the GoPayLocal dashboard, under **API keys**. The campaign page also shows a snippet with your key and product id filled in. Use the public key (`gpl_pk_…`), never a secret key (`gpl_sk_…`): the plugin refuses a secret key.

= The banner doesn't show. =

The banner shows only to visitors from a country your campaign discounts, while the campaign is active; the campaign page in GoPayLocal lists each country's discount. If you set **Allowed Domains** on the campaign, your site's domain must be in the list. A visitor who closed the banner doesn't see it again in that browser session.

= Can I show the banner only on some pages? =

Yes, with the `gopaylocal_show_banner` filter:

`add_filter( 'gopaylocal_show_banner', function () { return is_page( 'pricing' ); } );`

The `gopaylocal_product_id` filter changes the product per page, for example on a product page.

= How does applying the code in the cart work? =

The banner tells the page the visitor's code. The plugin keeps it in a cookie for the browser session, and applies it once the cart has something in it, on the cart and checkout pages and when an item is added. It applies only coupons GoPayLocal created in your store, and never when the cart already has a coupon. If the customer removes the code, it isn't applied again in that session. Turn it off in **Settings > GoPayLocal**.

= Does it work with caching plugins? =

Yes. The banner runs in the visitor's browser, so cached pages show it too. The code is applied when the cart and checkout pages load, which caching plugins normally leave uncached for WooCommerce.

= Is the plugin free? =

Yes, and so is GoPayLocal's free plan. GoPayLocal also has a paid plan, and you can run it on your own server for free.

== Changelog ==

= 1.0.0 =
* First release: the banner on every page, product id, no-storage mode, applying the code in the WooCommerce cart, and an API address for self-hosted GoPayLocal.
