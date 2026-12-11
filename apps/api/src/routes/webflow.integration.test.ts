// The Webflow routes against a real database, with Webflow itself faked
// (globalThis.fetch): connecting with a signed state, adding the banner loader
// to a site, removing it, disconnecting, and a token Webflow stops accepting.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { apiKeys, organizations, products, users, webflowConnections, webflowSites } from "../db/schema";
import { decrypt } from "../lib/crypto";
import { createTestBindings, createTestClient, mountRoutes } from "../test/helpers";
import { cleanupTestDb, closeTestDb, getTestDb } from "../test/setup";
import { signWebflowState, WEBFLOW_LOADER_NAME, WEBFLOW_LOADER_SOURCE, WEBFLOW_LOADER_VERSION } from "../services/webflow";
import webflowRoute from "./webflow";

const ORG = "test-org-webflow";
const OTHER_ORG = "test-org-webflow-other";
const USER = "test-user-id";
const PUBLIC_KEY = `gpl_pk_${"0123456789abcdef".repeat(4)}`;
const WEBFLOW_ENV = { WEBFLOW_CLIENT_ID: "client-123", WEBFLOW_CLIENT_SECRET: "secret-FAKE", API_BASE_URL: "https://api.example.com" };

type Seen = { method: string; url: string; body: unknown; auth: string | null };

/** Fakes Webflow: answers by "METHOD url" from `routes`, records every request. */
function fakeWebflow(routes: Record<string, (body: unknown) => { status: number; body?: unknown }>) {
  const seen: Seen[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const method = init?.method ?? "GET";
    const url = String(input);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const headers = new Headers(init?.headers);
    seen.push({ method, url, body, auth: headers.get("authorization") });
    const handler = routes[`${method} ${url}`];
    if (!handler) return new Response(JSON.stringify({ message: "not faked" }), { status: 500 });
    const res = handler(body);
    return new Response(res.body === undefined ? null : JSON.stringify(res.body), { status: res.status });
  });
  return { seen, spy };
}

async function seed() {
  const db = getTestDb();
  await db.insert(users).values({ id: USER, name: "Test User", email: "test-user@example.test" });
  await db.insert(organizations).values([
    { id: ORG, name: "Webflow test" },
    { id: OTHER_ORG, name: "Other" },
  ]);
  await db.insert(apiKeys).values([
    { id: "key-public", organizationId: ORG, name: "Site", keyType: "public", keyHash: "h1", keyPrefix: "gpl_pk_0123...", fullKey: PUBLIC_KEY },
    { id: "key-secret", organizationId: ORG, name: "Server", keyType: "secret", keyHash: "h2", keyPrefix: "gpl_sk_0123..." },
    { id: "key-other", organizationId: OTHER_ORG, name: "Other", keyType: "public", keyHash: "h3", keyPrefix: "gpl_pk_fedc...", fullKey: `gpl_pk_${"f".repeat(64)}` },
  ]);
  await db.insert(products).values([
    { id: "01JPRODUCT0000000000000000", organizationId: ORG, name: "Ebook", url: "https://shop.example.com", basePrice: 20 },
    { id: "01JOTHERPRODUCT00000000000", organizationId: OTHER_ORG, name: "Other", url: "https://other.example.com", basePrice: 20 },
  ]);
}

describe("Webflow routes", () => {
  let app = createTestClient(mountRoutes(webflowRoute), createTestBindings(WEBFLOW_ENV));

  beforeEach(async () => {
    await cleanupTestDb();
    await seed();
    app = createTestClient(mountRoutes(webflowRoute), createTestBindings(WEBFLOW_ENV));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await cleanupTestDb();
    await closeTestDb();
  });

  async function connect(token = "tok-FAKE") {
    const state = await signWebflowState(app.env.BETTER_AUTH_SECRET, { orgId: ORG, userId: USER });
    const webflow = fakeWebflow({
      "POST https://api.webflow.com/oauth/access_token": () => ({ status: 200, body: { access_token: token } }),
    });
    const res = await app.request(`/v1/teams/${ORG}/webflow/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "code-1", state }),
    });
    webflow.spy.mockRestore();
    return res;
  }

  it("says it isn't available, and refuses everything else, without the Webflow settings", async () => {
    const bare = createTestClient(mountRoutes(webflowRoute));
    const status = await bare.request(`/v1/teams/${ORG}/webflow`);
    expect(status.status).toBe(200);
    expect((await status.json()).data).toMatchObject({ available: false, connected: false });
    for (const [method, path] of [
      ["POST", "/webflow/authorize"],
      ["POST", "/webflow/connect"],
      ["GET", "/webflow/sites"],
      ["DELETE", "/webflow"],
    ] as const) {
      const res = await bare.request(`/v1/teams/${ORG}${path}`, { method, headers: { "Content-Type": "application/json" }, body: method === "GET" ? undefined : "{}" });
      expect(res.status, `${method} ${path}`).toBe(404);
    }
  });

  it("hands out Webflow's authorize URL with a state for this workspace and person", async () => {
    const res = await app.request(`/v1/teams/${ORG}/webflow/authorize`, { method: "POST" });
    expect(res.status).toBe(200);
    const url = new URL((await res.json()).data.url);
    expect(url.host).toBe("webflow.com");
    expect(url.searchParams.get("redirect_uri")).toBe("https://app.gopaylocal.com/dashboard/integrations/webflow");
    expect(url.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/);
  });

  it("connects with a valid state and stores the token encrypted", async () => {
    const res = await connect();
    expect(res.status).toBe(200);
    const [row] = await getTestDb().select().from(webflowConnections).where(eq(webflowConnections.organizationId, ORG));
    expect(row!.accessTokenEnc).not.toContain("tok-FAKE");
    expect(await decrypt(row!.accessTokenEnc, app.env.BETTER_AUTH_SECRET)).toBe("tok-FAKE");
    expect(row!.connectedByUserId).toBe(USER);

    const status = await (await app.request(`/v1/teams/${ORG}/webflow`)).json();
    expect(status.data).toMatchObject({ available: true, connected: true, status: "active", connectedBy: { id: USER, name: "Test User" } });
  });

  it("refuses a state from another workspace, another person, or none, without calling Webflow", async () => {
    const webflow = fakeWebflow({});
    for (const state of [
      await signWebflowState(app.env.BETTER_AUTH_SECRET, { orgId: OTHER_ORG, userId: USER }),
      await signWebflowState(app.env.BETTER_AUTH_SECRET, { orgId: ORG, userId: "someone-else" }),
      "not-a-state",
    ]) {
      const res = await app.request(`/v1/teams/${ORG}/webflow/connect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "code-1", state }),
      });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe("webflow_state");
    }
    expect(webflow.seen).toEqual([]);
    expect(await getTestDb().select().from(webflowConnections)).toEqual([]);
  });

  it("lists the authorized sites with what each has", async () => {
    await connect();
    await getTestDb().insert(webflowSites).values({
      id: "row-1",
      organizationId: ORG,
      siteId: "site-a",
      siteName: "Old name",
      publicKeyId: "key-public",
      scriptVersion: WEBFLOW_LOADER_VERSION,
    });
    const webflow = fakeWebflow({
      "GET https://api.webflow.com/v2/sites": () => ({
        status: 200,
        body: { sites: [{ id: "site-a", displayName: "Shop", shortName: "shop" }, { id: "site-b", shortName: "blog" }] },
      }),
    });
    const res = await app.request(`/v1/teams/${ORG}/webflow/sites`);
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data).toEqual([
      { id: "site-a", name: "Shop", domains: ["shop.webflow.io"], installed: expect.objectContaining({ siteId: "site-a", publicKeyId: "key-public" }) },
      { id: "site-b", name: "blog", domains: ["blog.webflow.io"], installed: null },
    ]);
    expect(webflow.seen[0]!.auth).toBe("Bearer tok-FAKE");
  });

  it("adds the loader to a site with the key, product and storage setting as attributes", async () => {
    await connect();
    const webflow = fakeWebflow({
      "GET https://api.webflow.com/v2/sites/site-a": () => ({ status: 200, body: { id: "site-a", displayName: "Shop" } }),
      "GET https://api.webflow.com/v2/sites/site-a/registered_scripts": () => ({ status: 200, body: { registeredScripts: [] } }),
      "POST https://api.webflow.com/v2/sites/site-a/registered_scripts/inline": () => ({ status: 201, body: { id: "gopaylocal" } }),
      "PUT https://api.webflow.com/v2/sites/site-a/custom_code": (body) => ({ status: 200, body }),
    });
    const res = await app.request(`/v1/teams/${ORG}/webflow/sites/site-a`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKeyId: "key-public", productId: "01JPRODUCT0000000000000000", noStorage: true }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({ publishNeeded: true, site: { siteId: "site-a", siteName: "Shop" } });

    const register = webflow.seen.find((s) => s.url.endsWith("/registered_scripts/inline"))!;
    expect(register.body).toEqual({ sourceCode: WEBFLOW_LOADER_SOURCE, version: WEBFLOW_LOADER_VERSION, displayName: WEBFLOW_LOADER_NAME, canCopy: false });
    const apply = webflow.seen.find((s) => s.method === "PUT")!;
    expect(apply.body).toEqual({
      scripts: [
        {
          id: "gopaylocal",
          location: "footer",
          version: WEBFLOW_LOADER_VERSION,
          attributes: {
            "data-gopaylocal-key": PUBLIC_KEY,
            "data-gopaylocal-api": "https://api.example.com",
            "data-gopaylocal-product": "01JPRODUCT0000000000000000",
            "data-gopaylocal-no-storage": "true",
          },
        },
      ],
    });
    const [row] = await getTestDb().select().from(webflowSites);
    expect(row).toMatchObject({ organizationId: ORG, siteId: "site-a", siteName: "Shop", publicKeyId: "key-public", noStorage: true });
  });

  it("changing a site's settings re-applies the loader, without registering it again", async () => {
    await connect();
    const routes = {
      "GET https://api.webflow.com/v2/sites/site-a": () => ({ status: 200, body: { id: "site-a", displayName: "Shop" } }),
      "GET https://api.webflow.com/v2/sites/site-a/registered_scripts": () => ({
        status: 200,
        body: { registeredScripts: [{ id: "gopaylocal", displayName: WEBFLOW_LOADER_NAME, version: WEBFLOW_LOADER_VERSION }] },
      }),
      "PUT https://api.webflow.com/v2/sites/site-a/custom_code": (body: unknown) => ({ status: 200, body }),
    };
    for (const noStorage of [false, true]) {
      fakeWebflow(routes);
      const res = await app.request(`/v1/teams/${ORG}/webflow/sites/site-a`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicKeyId: "key-public", noStorage }),
      });
      expect(res.status).toBe(200);
      vi.restoreAllMocks();
    }
    const rows = await getTestDb().select().from(webflowSites);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.noStorage).toBe(true);
  });

  it.each([
    ["a secret key", { publicKeyId: "key-secret" }],
    ["another workspace's key", { publicKeyId: "key-other" }],
    ["another workspace's product", { publicKeyId: "key-public", productId: "01JOTHERPRODUCT00000000000" }],
  ])("refuses %s without calling Webflow", async (_label, body) => {
    await connect();
    const webflow = fakeWebflow({});
    const res = await app.request(`/v1/teams/${ORG}/webflow/sites/site-a`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(400);
    expect(webflow.seen).toEqual([]);
  });

  it("asks to connect first, and refuses an http API address", async () => {
    const notConnected = await app.request(`/v1/teams/${ORG}/webflow/sites/site-a`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKeyId: "key-public" }),
    });
    expect(notConnected.status).toBe(409);

    const http = createTestClient(mountRoutes(webflowRoute), createTestBindings({ ...WEBFLOW_ENV, API_BASE_URL: "http://localhost:8787" }));
    const res = await http.request(`/v1/teams/${ORG}/webflow/sites/site-a`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKeyId: "key-public" }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("https");
  });

  it("marks the connection for reconnecting when Webflow refuses the token", async () => {
    await connect();
    fakeWebflow({ "GET https://api.webflow.com/v2/sites": () => ({ status: 401, body: { message: "invalid token" } }) });
    const res = await app.request(`/v1/teams/${ORG}/webflow/sites`);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("webflow_reconnect");
    const [row] = await getTestDb().select().from(webflowConnections);
    expect(row!.status).toBe("reconnect");

    // Connecting again makes it active.
    vi.restoreAllMocks();
    expect((await connect("tok-NEW")).status).toBe(200);
    const [again] = await getTestDb().select().from(webflowConnections);
    expect(again!.status).toBe("active");
  });

  it("removes the banner from one site", async () => {
    await connect();
    await getTestDb().insert(webflowSites).values({ id: "row-1", organizationId: ORG, siteId: "site-a", siteName: "Shop", scriptVersion: "1.0.0" });
    const webflow = fakeWebflow({ "DELETE https://api.webflow.com/v2/sites/site-a/custom_code": () => ({ status: 204 }) });
    const res = await app.request(`/v1/teams/${ORG}/webflow/sites/site-a`, { method: "DELETE" });
    expect(res.status).toBe(200);
    expect(webflow.seen.map((s) => s.method)).toEqual(["DELETE"]);
    expect(await getTestDb().select().from(webflowSites)).toEqual([]);
  });

  it("disconnecting removes the code from every site, revokes the token and forgets both", async () => {
    await connect();
    await getTestDb().insert(webflowSites).values([
      { id: "row-1", organizationId: ORG, siteId: "site-a", siteName: "Shop", scriptVersion: "1.0.0" },
      { id: "row-2", organizationId: ORG, siteId: "site-b", siteName: "Blog", scriptVersion: "1.0.0" },
    ]);
    const webflow = fakeWebflow({
      "DELETE https://api.webflow.com/v2/sites/site-a/custom_code": () => ({ status: 204 }),
      "DELETE https://api.webflow.com/v2/sites/site-b/custom_code": () => ({ status: 500, body: { message: "try later" } }),
      "POST https://webflow.com/oauth/revoke_authorization": () => ({ status: 200, body: { did_revoke: true } }),
    });
    const res = await app.request(`/v1/teams/${ORG}/webflow`, { method: "DELETE" });
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ disconnected: true, notRemoved: [{ siteId: "site-b", siteName: "Blog" }], publishNeeded: true });
    expect(webflow.seen.at(-1)!.url).toBe("https://webflow.com/oauth/revoke_authorization");
    expect(await getTestDb().select().from(webflowSites)).toEqual([]);
    expect(await getTestDb().select().from(webflowConnections)).toEqual([]);
  });

  it("a member can see the status but not connect or change sites", async () => {
    const member = createTestClient(mountRoutes(webflowRoute, { userId: USER, role: "member" }), createTestBindings(WEBFLOW_ENV));
    expect((await member.request(`/v1/teams/${ORG}/webflow`)).status).toBe(200);
    expect((await member.request(`/v1/teams/${ORG}/webflow/authorize`, { method: "POST" })).status).toBe(403);
    expect((await member.request(`/v1/teams/${ORG}/webflow/sites`)).status).toBe(403);
  });
});
