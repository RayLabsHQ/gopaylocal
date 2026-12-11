# GoPayLocal for WordPress

The plugin in [`gopaylocal/`](gopaylocal/) adds the banner script to every page of
a WordPress site, and on a WooCommerce store applies the visitor's code in the
cart. [`gopaylocal/readme.txt`](gopaylocal/readme.txt) is what WordPress.org shows:
what it does, the external service it calls and what that receives.

| Path | What |
|---|---|
| `gopaylocal/` | The plugin. Its contents are the zip and the SVN `trunk` |
| `assets/` | WordPress.org listing images (icon, banner): the SVN `/assets` folder, not part of the zip |
| `test/` | A WordPress + WooCommerce test in WordPress Playground |

## How it works

- **Banner.** `wp_enqueue_script` with `strategy: async`, in the footer, with no
  version suffix (the API serves the current banner). `script_loader_tag` adds
  `data-product` and `data-no-storage`. Nothing loads until a public key is saved.
- **Settings.** One option, `gopaylocal_settings`, through the Settings API. A
  secret key (`gpl_sk_`) is refused with the same advice the API gives.
- **Applying the code in the cart.** A few lines of inline script in the head
  listen for the banner's `gopaylocal:config` event and keep the code in a
  session cookie while a discount is offered. PHP applies it when an item is added
  (`woocommerce_add_to_cart`, which the Store API also fires) and on the cart and
  checkout pages. It only applies coupons with the `gopaylocal` meta that the
  WooCommerce integration sets, never when the cart already has a coupon, and not
  again in that session after the customer removes it. "Store nothing in
  visitors' browsers" turns it off, since it needs the cookie.

Filters: `gopaylocal_show_banner` (bool) and `gopaylocal_product_id` (string).

## Test

```sh
plugins/wordpress/test/run.sh                   # PHP 8.3
PHP_VERSION=7.4 plugins/wordpress/test/run.sh   # the oldest PHP the plugin supports
```

It starts WordPress with WooCommerce in [WordPress Playground](https://github.com/WordPress/wordpress-playground)
(no PHP or Docker needed, just Node), creates made-up coupons and settings, and
checks the script tag and every auto-apply case through WooCommerce's Store API.
It takes about two minutes, mostly WooCommerce's install.

To click around yourself, start the same site and open it in a browser:

```sh
npx @wp-playground/cli@latest server --login \
  --mount-before-install="$PWD/plugins/wordpress/gopaylocal:/wordpress/wp-content/plugins/gopaylocal" \
  --blueprint=plugins/wordpress/test/blueprint.json
```

Before a release, also run [Plugin Check](https://wordpress.org/plugins/plugin-check/)
on the plugin from **Tools > Plugin Check** (not WP-CLI: under Playground its code
sniffer can't read stdin). Its five runtime checks swap in a database drop-in that
Playground's SQLite setup doesn't survive, so leave the Performance category out
there, or run it on a regular WordPress.

## Release

1. Raise the version in three places: the `Version:` header and `GOPAYLOCAL_VERSION`
   in `gopaylocal.php`, and `Stable tag:` in `readme.txt`. Add a changelog entry.
2. Zip the folder: `cd plugins/wordpress && zip -r gopaylocal.zip gopaylocal -x '*.DS_Store'`.
3. The first release is uploaded at [wordpress.org/plugins/developers/add](https://wordpress.org/plugins/developers/add/)
   by the WordPress.org account that will own the plugin. After review, releases go
   through SVN: `gopaylocal/` into `trunk` and `tags/<version>`, `assets/` into `/assets`.
