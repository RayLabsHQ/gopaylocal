// Webflow: connect GoPayLocal's Webflow app, then add the banner to the sites
// its Webflow user chose (services/webflow.ts has the how and why). Hidden on
// a deployment without the WEBFLOW_* settings: the status route says
// `available: false` and every other route answers 404.
//
// Connecting: the dashboard asks /authorize for Webflow's URL (with a signed
// state), Webflow sends the browser back to the dashboard's callback page, and
// that page posts the code and state to /connect, with the session of the
// person who started it.

import { Hono, type Context } from "hono";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { ulid } from "ulid";
import { z } from "zod";
import type { AppEnv } from "../bindings";
import { authBaseURL } from "../auth";
import { createDb, type Database } from "../db";
import { apiKeys, products, users, webflowConnections, webflowSites } from "../db/schema";
import { decrypt, encrypt, tokenEncryptionSecret } from "../lib/crypto";
import { errorSummary } from "../lib/log";
import { scopeOf } from "../lib/product-access";
import { requirePermission } from "../middleware/permissions";
import {
  exchangeWebflowCode,
  loaderAttributes,
  removeWebflowEverywhere,
  signWebflowState,
  summarizeSite,
  verifyWebflowState,
  webflowAuthorizeUrl,
  webflowClient,
  webflowConfig,
  WebflowAuthError,
  WebflowError,
  WEBFLOW_LOADER_VERSION,
  type WebflowClient,
  type WebflowConfig,
} from "../services/webflow";

const app = new Hono<AppEnv>();

type SiteRow = typeof webflowSites.$inferSelect;

const SITE_ID = /^[A-Za-z0-9_-]{1,64}$/;

const connectSchema = z.object({
  code: z.string().min(1).max(512),
  state: z.string().min(1).max(1024),
});

const installSchema = z.object({
  publicKeyId: z.string().min(1).max(64),
  productId: z.string().min(1).max(64).nullable().optional(),
  noStorage: z.boolean().optional(),
});

function serializeSite(row: SiteRow) {
  return {
    siteId: row.siteId,
    siteName: row.siteName,
    publicKeyId: row.publicKeyId,
    productId: row.productId,
    noStorage: row.noStorage,
    scriptVersion: row.scriptVersion,
    updatedAt: row.updatedAt,
  };
}

function notAvailable(c: Context<AppEnv>) {
  return c.json({ error: "Webflow isn't set up on this deployment", code: "webflow_unavailable" }, 404);
}

/** This API's public address, as the loader on a Webflow site must call it. */
function publicApiBase(c: Context<AppEnv>): string {
  return (authBaseURL(c.env) ?? new URL(c.req.url).origin).replace(/\/+$/, "");
}

/** The workspace's Webflow client, or the response to send instead. */
async function connectedClient(
  c: Context<AppEnv>,
  db: Database,
  orgId: string,
): Promise<{ config: WebflowConfig; client: WebflowClient } | Response> {
  const config = webflowConfig(c.env);
  if (!config) return notAvailable(c);
  const [conn] = await db
    .select({ accessTokenEnc: webflowConnections.accessTokenEnc })
    .from(webflowConnections)
    .where(eq(webflowConnections.organizationId, orgId))
    .limit(1);
  if (!conn) return c.json({ error: "Connect Webflow first.", code: "webflow_not_connected" }, 409);
  const token = await decrypt(conn.accessTokenEnc, tokenEncryptionSecret(c.env));
  return { config, client: webflowClient(token) };
}

/** What to tell the dashboard when a Webflow call failed. */
async function webflowFailure(c: Context<AppEnv>, db: Database, orgId: string, err: unknown, action: string) {
  if (err instanceof WebflowAuthError) {
    await db
      .update(webflowConnections)
      .set({ status: "reconnect", updatedAt: new Date() })
      .where(eq(webflowConnections.organizationId, orgId));
    return c.json(
      { error: "Webflow no longer accepts GoPayLocal's access. Connect Webflow again.", code: "webflow_reconnect" },
      409,
    );
  }
  if (err instanceof WebflowError) {
    console.warn(`webflow: ${action} failed`, { orgId, status: err.status, error: err.message });
    if (err.status === 403 || err.status === 404) {
      return c.json(
        {
          error:
            "GoPayLocal has no access to that Webflow site. Connect Webflow again and choose the site when Webflow asks.",
          code: "webflow_site_access",
        },
        404,
      );
    }
    if (err.status === 429) {
      return c.json({ error: "Webflow is limiting requests right now. Try again in a minute." }, 503);
    }
    return c.json({ error: `Webflow answered with an error: ${err.message}` }, 502);
  }
  console.error(`webflow: ${action} failed`, { orgId, error: errorSummary(err) });
  return c.json({ error: `Couldn't ${action}` }, 500);
}

// Whether Webflow is available here, connected, and which sites have the banner.
app.get("/v1/teams/:orgId/webflow", requirePermission("integrations.view"), async (c) => {
  const orgId = c.req.param("orgId");
  if (!webflowConfig(c.env)) {
    return c.json({ data: { available: false, connected: false, status: null, connectedAt: null, connectedBy: null, sites: [] } });
  }
  const db = createDb(c.env);
  try {
    const [conn] = await db
      .select({
        status: webflowConnections.status,
        createdAt: webflowConnections.createdAt,
        connectedByUserId: webflowConnections.connectedByUserId,
        connectedByName: users.name,
      })
      .from(webflowConnections)
      .leftJoin(users, eq(users.id, webflowConnections.connectedByUserId))
      .where(eq(webflowConnections.organizationId, orgId))
      .limit(1);
    const sites = conn
      ? await db.select().from(webflowSites).where(eq(webflowSites.organizationId, orgId)).orderBy(asc(webflowSites.siteName))
      : [];
    return c.json({
      data: {
        available: true,
        connected: Boolean(conn),
        status: conn?.status ?? null,
        connectedAt: conn?.createdAt ?? null,
        connectedBy: conn?.connectedByUserId ? { id: conn.connectedByUserId, name: conn.connectedByName } : null,
        sites: sites.map(serializeSite),
      },
    });
  } catch (err) {
    console.error("webflow: failed to load the connection", { orgId, error: errorSummary(err) });
    return c.json({ error: "Failed to load the Webflow connection" }, 500);
  }
});

// The Webflow address to send the browser to, with a state bound to this
// workspace and person.
app.post("/v1/teams/:orgId/webflow/authorize", requirePermission("integrations.manage"), async (c) => {
  const config = webflowConfig(c.env);
  if (!config) return notAvailable(c);
  // integrations.manage: always a signed-in owner or admin, never a key.
  const { userId } = scopeOf(c);
  const state = await signWebflowState(c.env.BETTER_AUTH_SECRET, { orgId: c.req.param("orgId"), userId });
  return c.json({ data: { url: webflowAuthorizeUrl(config, state) } });
});

// What Webflow sent back to the dashboard's callback page.
app.post("/v1/teams/:orgId/webflow/connect", requirePermission("integrations.manage"), async (c) => {
  const orgId = c.req.param("orgId");
  const config = webflowConfig(c.env);
  if (!config) return notAvailable(c);
  const parsed = connectSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Missing the code Webflow sends back" }, 400);

  const { userId } = scopeOf(c);
  if (!userId || !(await verifyWebflowState(c.env.BETTER_AUTH_SECRET, parsed.data.state, { orgId, userId }))) {
    return c.json(
      {
        error: "This Webflow link has expired or was started by someone else. Connect Webflow again from Integrations.",
        code: "webflow_state",
      },
      400,
    );
  }

  const db = createDb(c.env);
  let token: string;
  try {
    token = await exchangeWebflowCode(config, parsed.data.code);
  } catch (err) {
    console.warn("webflow: code exchange failed", { orgId, status: err instanceof WebflowError ? err.status : null });
    return c.json({ error: "Webflow didn't accept the authorization. Connect Webflow again." }, 502);
  }

  try {
    const accessTokenEnc = await encrypt(token, tokenEncryptionSecret(c.env));
    const now = new Date();
    await db
      .insert(webflowConnections)
      .values({ organizationId: orgId, accessTokenEnc, status: "active", connectedByUserId: userId })
      .onConflictDoUpdate({
        target: webflowConnections.organizationId,
        set: { accessTokenEnc, status: "active", connectedByUserId: userId, updatedAt: now },
      });
    return c.json({ data: { connected: true } });
  } catch (err) {
    console.error("webflow: failed to save the connection", { orgId, error: errorSummary(err) });
    return c.json({ error: "Failed to save the Webflow connection" }, 500);
  }
});

// The sites the Webflow user gave GoPayLocal, with what each one has.
app.get("/v1/teams/:orgId/webflow/sites", requirePermission("integrations.manage"), async (c) => {
  const orgId = c.req.param("orgId");
  const db = createDb(c.env);
  try {
    const ctx = await connectedClient(c, db, orgId);
    if (ctx instanceof Response) return ctx;
    let sites;
    try {
      sites = await ctx.client.listSites();
    } catch (err) {
      return await webflowFailure(c, db, orgId, err, "list the Webflow sites");
    }
    const rows = await db.select().from(webflowSites).where(eq(webflowSites.organizationId, orgId));
    const bySite = new Map(rows.map((r) => [r.siteId, r]));
    return c.json({
      data: sites.map((site) => {
        const row = bySite.get(site.id);
        return { ...summarizeSite(site), installed: row ? serializeSite(row) : null };
      }),
    });
  } catch (err) {
    console.error("webflow: failed to list sites", { orgId, error: errorSummary(err) });
    return c.json({ error: "Failed to list the Webflow sites" }, 500);
  }
});

// Add the banner to a site, or change what it uses.
app.put("/v1/teams/:orgId/webflow/sites/:siteId", requirePermission("integrations.manage"), async (c) => {
  const orgId = c.req.param("orgId");
  const siteId = c.req.param("siteId");
  if (!SITE_ID.test(siteId)) return c.json({ error: "Not a Webflow site id" }, 400);
  const parsed = installSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Choose a public key", details: parsed.error.flatten() }, 400);
  const { publicKeyId, productId = null, noStorage = false } = parsed.data;

  const apiBase = publicApiBase(c);
  if (!apiBase.startsWith("https://")) {
    return c.json({ error: "Webflow sites are served over https, so this API's address (API_BASE_URL) must be https too." }, 400);
  }

  const db = createDb(c.env);
  try {
    const [key] = await db
      .select({ fullKey: apiKeys.fullKey })
      .from(apiKeys)
      .where(
        and(
          eq(apiKeys.id, publicKeyId),
          eq(apiKeys.organizationId, orgId),
          eq(apiKeys.keyType, "public"),
          isNotNull(apiKeys.fullKey),
        ),
      )
      .limit(1);
    if (!key?.fullKey) return c.json({ error: "Choose one of this workspace's public keys." }, 400);
    if (productId) {
      const [product] = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, productId), eq(products.organizationId, orgId)))
        .limit(1);
      if (!product) return c.json({ error: "That product isn't in this workspace." }, 400);
    }

    const ctx = await connectedClient(c, db, orgId);
    if (ctx instanceof Response) return ctx;
    let siteName: string;
    try {
      siteName = summarizeSite(await ctx.client.getSite(siteId)).name;
      const scriptId = await ctx.client.ensureLoader(siteId);
      await ctx.client.applyLoader(siteId, scriptId, loaderAttributes({ publicKey: key.fullKey, apiBase, productId, noStorage }));
    } catch (err) {
      return await webflowFailure(c, db, orgId, err, "add the banner to the Webflow site");
    }

    const now = new Date();
    const values = { siteName, publicKeyId, productId, noStorage, scriptVersion: WEBFLOW_LOADER_VERSION, updatedAt: now };
    const [row] = await db
      .insert(webflowSites)
      .values({ id: ulid(), organizationId: orgId, siteId, ...values })
      .onConflictDoUpdate({ target: [webflowSites.organizationId, webflowSites.siteId], set: values })
      .returning();
    return c.json({ data: { site: serializeSite(row!), publishNeeded: true } });
  } catch (err) {
    console.error("webflow: failed to add the banner", { orgId, error: errorSummary(err) });
    return c.json({ error: "Failed to add the banner to the Webflow site" }, 500);
  }
});

// Remove the banner from a site.
app.delete("/v1/teams/:orgId/webflow/sites/:siteId", requirePermission("integrations.manage"), async (c) => {
  const orgId = c.req.param("orgId");
  const siteId = c.req.param("siteId");
  if (!SITE_ID.test(siteId)) return c.json({ error: "Not a Webflow site id" }, 400);
  const db = createDb(c.env);
  try {
    const ctx = await connectedClient(c, db, orgId);
    if (ctx instanceof Response) return ctx;
    try {
      await ctx.client.removeCode(siteId);
    } catch (err) {
      return await webflowFailure(c, db, orgId, err, "remove the banner from the Webflow site");
    }
    await db.delete(webflowSites).where(and(eq(webflowSites.organizationId, orgId), eq(webflowSites.siteId, siteId)));
    return c.json({ data: { removed: true, publishNeeded: true } });
  } catch (err) {
    console.error("webflow: failed to remove the banner", { orgId, error: errorSummary(err) });
    return c.json({ error: "Failed to remove the banner from the Webflow site" }, 500);
  }
});

// Disconnect: remove the banner from every site, end the token, forget both.
app.delete("/v1/teams/:orgId/webflow", requirePermission("integrations.manage"), async (c) => {
  const orgId = c.req.param("orgId");
  if (!webflowConfig(c.env)) return notAvailable(c);
  const db = createDb(c.env);
  try {
    const [conn] = await db
      .select({ accessTokenEnc: webflowConnections.accessTokenEnc })
      .from(webflowConnections)
      .where(eq(webflowConnections.organizationId, orgId))
      .limit(1);
    if (!conn) return c.json({ error: "Webflow isn't connected" }, 404);
    const sites = await db
      .select({ siteId: webflowSites.siteId, siteName: webflowSites.siteName })
      .from(webflowSites)
      .where(eq(webflowSites.organizationId, orgId));

    const result = await removeWebflowEverywhere(c.env, conn.accessTokenEnc, sites);

    await db.transaction(async (tx) => {
      await tx.delete(webflowSites).where(eq(webflowSites.organizationId, orgId));
      await tx.delete(webflowConnections).where(eq(webflowConnections.organizationId, orgId));
    });
    return c.json({ data: { disconnected: true, notRemoved: result.notRemoved, publishNeeded: sites.length > 0 } });
  } catch (err) {
    console.error("webflow: failed to disconnect", { orgId, error: errorSummary(err) });
    return c.json({ error: "Failed to disconnect Webflow" }, 500);
  }
});

export default app;
