#!/usr/bin/env bash
# Checks the plugin in a real WordPress + WooCommerce, run by WordPress Playground
# (PHP compiled to WebAssembly, no Docker or PHP needed): the banner's script tag,
# and applying the code in the cart in every case the plugin promises.
#
#   plugins/wordpress/test/run.sh            # PHP 8.3
#   PHP_VERSION=7.4 plugins/wordpress/test/run.sh
#
# Everything is made up: the public key, the coupons, and an API address on
# .invalid, so the page never calls a real GoPayLocal server.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN="$(cd "$HERE/../gopaylocal" && pwd)"
PORT="${PORT:-9419}"
B="http://127.0.0.1:$PORT"
WORK="$(mktemp -d)"
FAILED=0

cleanup() {
  [ -n "${SERVER_PID:-}" ] && kill "$SERVER_PID" 2>/dev/null || true
  lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "Starting WordPress Playground (PHP ${PHP_VERSION:-8.3}) on port $PORT..."
npx -y @wp-playground/cli@latest server \
  --php="${PHP_VERSION:-8.3}" --port="$PORT" \
  `# Playground warns that fewer than 6 workers can deadlock on file locks;` \
  `# its default is lower on a CI machine with few cores.` \
  --workers=6 \
  --mount-before-install="$PLUGIN:/wordpress/wp-content/plugins/gopaylocal" \
  --blueprint="$HERE/blueprint.json" >"$WORK/server.log" 2>&1 &
SERVER_PID=$!

for _ in $(seq 1 120); do
  grep -q "Ready!" "$WORK/server.log" 2>/dev/null && break
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then cat "$WORK/server.log"; echo "Playground exited"; exit 1; fi
  sleep 5
done
grep -q "Ready!" "$WORK/server.log" || { cat "$WORK/server.log"; echo "Playground didn't start"; exit 1; }

# A guest: Playground signs in every new client unless this cookie is set.
jar() {
  printf '127.0.0.1\tFALSE\t/\tFALSE\t0\tplayground_auto_login_already_happened\t1\n' >"$WORK/$1"
  if [ -n "${2:-}" ]; then add_code "$1" "$2"; fi
}
add_code() { printf '127.0.0.1\tFALSE\t/\tFALSE\t0\tgopaylocal_code\t%s\n' "$2" >>"$WORK/$1"; }
get() { curl -sS -b "$WORK/$1" -c "$WORK/$1" "$B$2" -o /dev/null; }
nonce() { curl -sS -b "$WORK/$1" -c "$WORK/$1" -D - "$B/wp-json/wc/store/v1/cart" -o /dev/null | awk 'tolower($1)=="nonce:" {print $2}' | tr -d '\r'; }
store_post() {
  local n; n="$(nonce "$1")"
  curl -sS -b "$WORK/$1" -c "$WORK/$1" -H "Nonce: $n" -H "Content-Type: application/json" -X POST "$B/wp-json/wc/store/v1/cart/$2" -d "$3" -o /dev/null
}
# Reads a JSON file and prints what the expression makes of it, or "unreadable".
json() { node -e 'const fs=require("fs");try{const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));console.log(eval(process.argv[2]))}catch{console.log("unreadable")}' "$1" "$2"; }
# The codes in a client's cart; on an answer that isn't the cart, its status.
coupons() {
  local status; status="$(curl -sS -b "$WORK/$1" -c "$WORK/$1" -o "$WORK/body" -w '%{http_code}' "$B/wp-json/wc/store/v1/cart" || echo 000)"
  local codes; codes="$(json "$WORK/body" 'j.coupons.map(c=>c.code).join(",")')"
  if [ "$codes" = "unreadable" ]; then echo "no cart (HTTP $status)"; else echo "$codes"; fi
}
expect() {
  if [ "$2" = "$3" ]; then printf 'PASS  %s\n' "$1"; else printf 'FAIL  %s: expected "%s", got "%s"\n' "$1" "$3" "$2"; FAILED=1; fi
}
# What a stranger needs to see why: the last answer and the end of Playground's output.
explain() {
  echo "--- last response (HTTP ${1:-?}), first 1500 bytes ---"
  head -c 1500 "$WORK/body" 2>/dev/null || true
  echo
  echo "--- Playground output, last 60 lines ---"
  tail -n 60 "$WORK/server.log"
}

# "Ready!" can come before WooCommerce answers; wait for the test product.
PRODUCT="unreadable"
for _ in $(seq 1 60); do
  STATUS="$(curl -sS -b "playground_auto_login_already_happened=1" -o "$WORK/body" -w '%{http_code}' "$B/wp-json/wc/store/v1/products" || echo 000)"
  PRODUCT="$(json "$WORK/body" 'j[0].id')"
  [[ "$PRODUCT" =~ ^[0-9]+$ ]] && break
  sleep 2
done
if ! [[ "$PRODUCT" =~ ^[0-9]+$ ]]; then
  echo "FAIL  WooCommerce didn't list the test product within 2 minutes"
  explain "$STATUS"
  exit 1
fi

# The banner tag: async, product, key in the address, no version suffix.
TAG="$(curl -sS -b "playground_auto_login_already_happened=1" "$B/" | grep -o '<script[^>]*id="gopaylocal-banner-js"[^>]*>' || true)"
expect "banner tag has data-product" "$(grep -c 'data-product="prod_test"' <<<"$TAG")" "1"
expect "banner tag is async" "$(grep -c ' async' <<<"$TAG")" "1"
expect "banner tag has no ver=" "$(grep -c 'ver=' <<<"$TAG")" "0"

jar a PPP-IN40-K7QX; get a "/?add-to-cart=$PRODUCT"
expect "applies a GoPayLocal code when an item is added" "$(coupons a)" "ppp-in40-k7qx"

jar b PPP-BR30-ZZZZ; get b "/?add-to-cart=$PRODUCT"
expect "ignores a coupon GoPayLocal didn't create" "$(coupons b)" ""

jar c '%3Cscript%3E'; get c "/?add-to-cart=$PRODUCT"
expect "ignores a value that isn't a code" "$(coupons c)" ""

jar d; get d "/?add-to-cart=$PRODUCT"; add_code d PPP-IN40-K7QX; get d /cart/
expect "applies on the cart page when the code arrives later" "$(coupons d)" "ppp-in40-k7qx"

jar e; get e "/?add-to-cart=$PRODUCT"; store_post e apply-coupon '{"code":"summer10"}'; add_code e PPP-IN40-K7QX; get e /cart/
expect "never replaces the customer's own coupon" "$(coupons e)" "summer10"

jar f PPP-IN40-K7QX; get f "/?add-to-cart=$PRODUCT"; store_post f remove-coupon '{"code":"ppp-in40-k7qx"}'
get f /cart/; get f /checkout/; get f "/?add-to-cart=$PRODUCT"
expect "doesn't apply a code again after the customer removed it" "$(coupons f)" ""

jar g PPP-IN40-K7QX; store_post g add-item "{\"id\":$PRODUCT,\"quantity\":1}"
expect "applies through the Store API (block themes)" "$(coupons g)" "ppp-in40-k7qx"

if [ "$FAILED" -ne 0 ]; then explain; fi
exit "$FAILED"
