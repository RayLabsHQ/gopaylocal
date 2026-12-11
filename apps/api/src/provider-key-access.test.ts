// PROVIDER_KEY_ACCESS (packages/shared) tells merchants which permissions their
// payment platform key needs, and leaves out checkout permissions because the
// app never creates a checkout with their key. Only the verify:provider tool
// does. If the app starts calling a checkout method, add the permission it
// needs to PROVIDER_KEY_ACCESS and to the integration's docs page, then update
// this test.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PROVIDER_KEY_ACCESS } from '@gopaylocal/shared/constants';

const srcDir = fileURLToPath(new URL('.', import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('provider key permissions', () => {
  it('the app never builds a checkout with a merchant key', () => {
    const callers = sourceFiles(srcDir)
      .filter((path) => !relative(srcDir, path).startsWith(join('services', 'providers')))
      .filter((path) => /\.(buildCheckoutUrl|createCheckoutSession)\s*\(/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(srcDir, path));
    expect(callers).toEqual([]);
  });
});

// The Stripe app (plugins/stripe-app) installs with a restricted key that has
// exactly the permissions in its manifest. They must be the ones the Connect
// panel and the Stripe docs page list, or the key it hands out would be refused
// halfway (or ask for more than GoPayLocal uses).
describe('the Stripe app', () => {
  const STRIPE_APP_PERMISSION: Record<string, string> = {
    product_read: 'Products: Read',
    plan_read: 'Prices: Read',
    coupon_write: 'Coupons: Write',
    promotion_code_write: 'Promotion Codes: Write',
    webhook_write: 'Webhook Endpoints: Write',
  };

  it('asks for exactly the permissions a Stripe key needs', () => {
    const manifest = JSON.parse(
      readFileSync(fileURLToPath(new URL('../../../plugins/stripe-app/stripe-app.json', import.meta.url)), 'utf8'),
    ) as { stripe_api_access_type: string; permissions: { permission: string }[] };
    expect(manifest.stripe_api_access_type).toBe('restricted_api_key');
    const asked = manifest.permissions.map((p) => STRIPE_APP_PERMISSION[p.permission] ?? p.permission);
    expect(asked.sort()).toEqual(PROVIDER_KEY_ACCESS.stripe.permissions.map((p) => p.name).sort());
  });
});
