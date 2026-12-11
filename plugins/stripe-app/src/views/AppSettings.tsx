import { Box, Button, Divider, Icon, Inline, Link, SettingsView } from "@stripe/ui-extension-sdk/ui";

/** Where the merchant pastes the key. */
export const DASHBOARD_URL = "https://app.gopaylocal.com/dashboard/integrations";
/** The Stripe integration's docs. */
export const GUIDE_URL = "https://docs.gopaylocal.com/integrations/stripe/";

/** What GoPayLocal does with each permission this app's key has (stripe-app.json). */
export const KEY_USES: readonly { permission: string; use: string }[] = [
  { permission: "Products: Read", use: "Importing your products" },
  { permission: "Prices: Read", use: "Showing each product's price when you import it" },
  { permission: "Coupons: Write", use: "Creating, listing and deleting the coupon behind each code" },
  { permission: "Promotion Codes: Write", use: "Creating and listing the codes customers enter" },
  { permission: "Webhook Endpoints: Write", use: "Creating the webhook that reports redemptions, and removing it when you disconnect" },
];

const STEPS: readonly string[] = [
  "Click View API keys on this page and copy the key. Stripe shows a live key only once: if you lose it, roll it and use the new one.",
  "In GoPayLocal, choose Live in the sidebar (Test for a key from a sandbox), open Integrations and click Connect next to Stripe.",
  "Paste the key and click Verify and connect. GoPayLocal checks it with Stripe before saving it.",
];

const AppSettings = () => (
  <SettingsView>
    <Box css={{ stack: "y", gap: "medium", padding: "large", width: "fill" }}>
      <Box css={{ font: "heading" }}>Connect Stripe to GoPayLocal</Box>
      <Box css={{ font: "body" }}>
        Installing this app created a restricted key with only the permissions GoPayLocal uses. Give it to
        GoPayLocal, and GoPayLocal creates a coupon and a promotion code in Stripe for each country your campaign
        discounts.
      </Box>
      <Box css={{ stack: "y", gap: "small" }}>
        {STEPS.map((step, i) => (
          <Inline key={step} css={{ font: "body" }}>
            {`${i + 1}. ${step}`}
          </Inline>
        ))}
      </Box>
      <Box css={{ stack: "x", gap: "small" }}>
        <Button type="primary" target="_blank" href={DASHBOARD_URL}>
          Open GoPayLocal
          <Icon name="external" />
        </Button>
        <Button target="_blank" href={GUIDE_URL}>
          Setup guide
          <Icon name="external" />
        </Button>
      </Box>
      <Divider />
      <Box css={{ font: "heading" }}>What the key is for</Box>
      <Box css={{ stack: "y", gap: "xsmall" }}>
        {KEY_USES.map(({ permission, use }) => (
          <Inline key={permission} css={{ font: "body" }}>
            {`${permission}: ${use}`}
          </Inline>
        ))}
      </Box>
      <Box css={{ font: "caption", color: "secondary" }}>
        If you roll the key, paste the new one in GoPayLocal: Integrations, then Manage on the Stripe card. Until
        then GoPayLocal can’t create new codes; codes already in Stripe keep working.{" "}
        <Link target="_blank" href="https://gopaylocal.com/legal/privacy">
          Privacy policy
        </Link>
      </Box>
    </Box>
  </SettingsView>
);

export default AppSettings;
