import { render } from "@stripe/ui-extension-sdk/testing";
import { Button, Link, SettingsView } from "@stripe/ui-extension-sdk/ui";
import { readFileSync } from "fs";
import { join } from "path";
import AppSettings, { DASHBOARD_URL, GUIDE_URL, KEY_USES } from "./AppSettings";

describe("AppSettings", () => {
  it("tells the merchant where to paste the key", () => {
    const { wrapper } = render(<AppSettings />);
    const view = wrapper.find(SettingsView);
    expect(view).toContainText("Connect Stripe to GoPayLocal");
    expect(view).toContainText("View API keys");
    expect(view).toContainText("Verify and connect");

    const buttons = wrapper.findAll(Button);
    expect(buttons).toHaveLength(2);
    expect(buttons[0]!.prop("href")).toBe(DASHBOARD_URL);
    expect(buttons[0]!.prop("target")).toBe("_blank");
    expect(buttons[1]!.prop("href")).toBe(GUIDE_URL);
    expect(wrapper.find(Link)!.prop("href")).toBe("https://gopaylocal.com/legal/privacy");
  });

  it("lists every permission the key has", () => {
    const { wrapper } = render(<AppSettings />);
    for (const { permission } of KEY_USES) expect(wrapper.find(SettingsView)).toContainText(permission);
  });

  // The list on the page and the manifest must name the same permissions.
  it("matches the permissions in stripe-app.json", () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, "../../stripe-app.json"), "utf8")) as {
      permissions: { permission: string }[];
    };
    const names: Record<string, string> = {
      product_read: "Products: Read",
      plan_read: "Prices: Read",
      coupon_write: "Coupons: Write",
      promotion_code_write: "Promotion Codes: Write",
      webhook_write: "Webhook Endpoints: Write",
    };
    expect(manifest.permissions.map((p) => names[p.permission])).toEqual(KEY_USES.map((u) => u.permission));
  });
});
