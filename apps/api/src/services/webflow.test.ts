import { describe, expect, it, vi } from "vitest";
import { encrypt } from "../lib/crypto";
import { createTestBindings } from "../test/helpers";
import {
  exchangeWebflowCode,
  loaderAttributes,
  removeWebflowEverywhere,
  revokeWebflowToken,
  signWebflowState,
  summarizeSite,
  verifyWebflowState,
  webflowAuthorizeUrl,
  webflowClient,
  webflowConfig,
  WebflowAuthError,
  WebflowError,
  WEBFLOW_LOADER_NAME,
  WEBFLOW_LOADER_SOURCE,
  WEBFLOW_LOADER_VERSION,
} from "./webflow";

const KEY = `gpl_pk_${"0123456789abcdef".repeat(4)}`;
const CONFIG = { clientId: "client-123", clientSecret: "secret-FAKE", redirectUri: "https://app.example.com/dashboard/integrations/webflow" };

// ── The loader ──────────────────────────────────────────────────────────────

interface FakeElement {
  attrs: Record<string, string>;
  src?: string;
  async?: boolean;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
}

function element(attrs: Record<string, string> = {}): FakeElement {
  return {
    attrs: { ...attrs },
    getAttribute(name) {
      return name in this.attrs ? this.attrs[name]! : null;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
  };
}

/** Runs the loader on a page whose script tag has `attrs`; returns what it appended. */
function runLoader(attrs: Record<string, string>, page: { currentScript?: boolean; existingBanner?: boolean } = {}) {
  const script = element(attrs);
  const appended: FakeElement[] = [];
  const document = {
    currentScript: page.currentScript === false ? null : script,
    querySelector(selector: string) {
      if (selector === "script[data-gopaylocal-key]") return "data-gopaylocal-key" in attrs ? script : null;
      if (selector === 'script[src*="/v1/banner/script.js"]') return page.existingBanner ? element() : null;
      throw new Error(`unexpected selector ${selector}`);
    },
    createElement(tag: string) {
      expect(tag).toBe("script");
      return element();
    },
    body: { appendChild: (el: FakeElement) => appended.push(el) },
    head: null,
  };
  new Function("document", WEBFLOW_LOADER_SOURCE)(document);
  return appended;
}

describe("the Webflow loader", () => {
  const settings = { publicKey: KEY, apiBase: "https://api.example.com", productId: "01JPRODUCT0000000000000000", noStorage: true };

  it("fits Webflow's limit for an inline script and has no <script> tag", () => {
    expect(WEBFLOW_LOADER_SOURCE.length).toBeLessThanOrEqual(2000);
    expect(WEBFLOW_LOADER_SOURCE).not.toMatch(/<\/?script/i);
    expect(WEBFLOW_LOADER_NAME).toMatch(/^[A-Za-z0-9]{1,50}$/);
    expect(WEBFLOW_LOADER_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("adds the banner tag the docs show, from its attributes", () => {
    const [banner, ...rest] = runLoader(loaderAttributes(settings));
    expect(rest).toEqual([]);
    expect(banner!.src).toBe(`https://api.example.com/v1/banner/script.js?key=${KEY}`);
    expect(banner!.async).toBe(true);
    expect(banner!.attrs).toEqual({ "data-product": settings.productId, "data-no-storage": "" });
  });

  it("leaves out the product and storage attributes when they aren't set", () => {
    const [banner] = runLoader(loaderAttributes({ ...settings, productId: null, noStorage: false }));
    expect(banner!.attrs).toEqual({});
  });

  it("finds its tag when the browser doesn't say which script is running", () => {
    expect(runLoader(loaderAttributes(settings), { currentScript: false })).toHaveLength(1);
  });

  it("does nothing when the page already has the banner tag", () => {
    expect(runLoader(loaderAttributes(settings), { existingBanner: true })).toEqual([]);
  });

  it.each([
    ["a secret key", { ...loaderAttributes(settings), "data-gopaylocal-key": "gpl_sk_" + "0".repeat(64) }],
    ["a malformed key", { ...loaderAttributes(settings), "data-gopaylocal-key": `${KEY}"><img>` }],
    ["an http API", { ...loaderAttributes(settings), "data-gopaylocal-api": "http://api.example.com" }],
    ["a script URL as API", { ...loaderAttributes(settings), "data-gopaylocal-api": "javascript:alert(1)//" }],
    ["no attributes", {}],
  ])("refuses %s", (_label, attrs) => {
    expect(runLoader(attrs)).toEqual([]);
  });

  it("drops a product id that isn't one", () => {
    const [banner] = runLoader({ ...loaderAttributes(settings), "data-gopaylocal-product": 'x" onload="alert(1)' });
    expect(banner!.attrs["data-product"]).toBeUndefined();
  });

  it("trims a trailing slash from the API address", () => {
    const [banner] = runLoader(loaderAttributes({ ...settings, apiBase: "https://gpl.example.com/api/" }));
    expect(banner!.src).toBe(`https://gpl.example.com/api/v1/banner/script.js?key=${KEY}`);
  });
});

// ── Configuration and OAuth ─────────────────────────────────────────────────

describe("webflowConfig", () => {
  it("is null without both Webflow settings", () => {
    expect(webflowConfig({ WEBFLOW_CLIENT_ID: "a" })).toBeNull();
    expect(webflowConfig({ WEBFLOW_CLIENT_SECRET: "b" })).toBeNull();
  });

  it("uses the hosted dashboard for the redirect URI when hosted", () => {
    expect(webflowConfig({ WEBFLOW_CLIENT_ID: "a", WEBFLOW_CLIENT_SECRET: "b" })?.redirectUri).toBe(
      "https://app.gopaylocal.com/dashboard/integrations/webflow",
    );
  });

  it("uses APP_BASE_URL when set, and is null when self-hosted without it", () => {
    expect(
      webflowConfig({ WEBFLOW_CLIENT_ID: "a", WEBFLOW_CLIENT_SECRET: "b", APP_BASE_URL: "https://gpl.example.com/", SELF_HOSTED: "true" })
        ?.redirectUri,
    ).toBe("https://gpl.example.com/dashboard/integrations/webflow");
    expect(webflowConfig({ WEBFLOW_CLIENT_ID: "a", WEBFLOW_CLIENT_SECRET: "b", SELF_HOSTED: "true" })).toBeNull();
  });
});

describe("webflowAuthorizeUrl", () => {
  it("asks for the three scopes, with the redirect URI and state", () => {
    const url = new URL(webflowAuthorizeUrl(CONFIG, "state-1"));
    expect(url.origin + url.pathname).toBe("https://webflow.com/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: "client-123",
      redirect_uri: CONFIG.redirectUri,
      scope: "sites:read custom_code:read custom_code:write",
      state: "state-1",
    });
  });
});

describe("OAuth state", () => {
  const SECRET = "test-secret-FAKE";
  const subject = { orgId: "org-1", userId: "user-1" };
  const now = Date.UTC(2026, 11, 11, 12);

  it("verifies for the same workspace and person within 15 minutes", async () => {
    const state = await signWebflowState(SECRET, subject, now);
    expect(await verifyWebflowState(SECRET, state, subject, now + 14 * 60_000)).toBe(true);
  });

  it("is refused after 15 minutes, for another workspace or person, or with another secret", async () => {
    const state = await signWebflowState(SECRET, subject, now);
    expect(await verifyWebflowState(SECRET, state, subject, now + 15 * 60_000)).toBe(false);
    expect(await verifyWebflowState(SECRET, state, { ...subject, orgId: "org-2" }, now)).toBe(false);
    expect(await verifyWebflowState(SECRET, state, { ...subject, userId: "user-2" }, now)).toBe(false);
    expect(await verifyWebflowState("other-secret", state, subject, now)).toBe(false);
  });

  it("is refused when changed or malformed", async () => {
    const state = await signWebflowState(SECRET, subject, now);
    const [payload, signature] = state.split(".");
    const forged = Buffer.from(JSON.stringify({ o: "org-2", u: "user-1", e: now / 1000 + 600, n: "x" })).toString("base64url");
    expect(await verifyWebflowState(SECRET, `${forged}.${signature}`, { ...subject, orgId: "org-2" }, now)).toBe(false);
    expect(await verifyWebflowState(SECRET, `${payload}.${signature}.x`, subject, now)).toBe(false);
    expect(await verifyWebflowState(SECRET, payload!, subject, now)).toBe(false);
    expect(await verifyWebflowState(SECRET, "", subject, now)).toBe(false);
  });

  it("is different every time", async () => {
    expect(await signWebflowState(SECRET, subject, now)).not.toBe(await signWebflowState(SECRET, subject, now));
  });
});

// ── Webflow calls ───────────────────────────────────────────────────────────

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

function fakeFetch(...responses: Array<{ status: number; body?: unknown }>) {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const next = responses.shift();
    if (!next) throw new Error(`unexpected request ${init?.method} ${String(input)}`);
    return new Response(next.body === undefined ? null : JSON.stringify(next.body), { status: next.status });
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

describe("exchangeWebflowCode", () => {
  it("posts the code with the app's credentials and returns the token", async () => {
    const { impl, calls } = fakeFetch({ status: 200, body: { access_token: "tok-FAKE", token_type: "bearer" } });
    expect(await exchangeWebflowCode(CONFIG, "code-1", impl)).toBe("tok-FAKE");
    expect(calls[0]).toMatchObject({
      url: "https://api.webflow.com/oauth/access_token",
      method: "POST",
      body: {
        client_id: "client-123",
        client_secret: "secret-FAKE",
        code: "code-1",
        grant_type: "authorization_code",
        redirect_uri: CONFIG.redirectUri,
      },
    });
  });

  it("reports a refused code as a bad request, never as a refused token", async () => {
    const { impl } = fakeFetch({ status: 401, body: { message: "invalid_grant" } });
    const err = await exchangeWebflowCode(CONFIG, "used-code", impl).catch((e) => e);
    expect(err).toBeInstanceOf(WebflowError);
    expect(err).not.toBeInstanceOf(WebflowAuthError);
    expect(err.status).toBe(400);
  });

  it("refuses an answer without a token", async () => {
    const { impl } = fakeFetch({ status: 200, body: {} });
    await expect(exchangeWebflowCode(CONFIG, "code-1", impl)).rejects.toThrow("didn't return an access token");
  });
});

describe("revokeWebflowToken", () => {
  it("is true only when Webflow says it revoked", async () => {
    const ok = fakeFetch({ status: 200, body: { did_revoke: true } });
    expect(await revokeWebflowToken(CONFIG, "tok-FAKE", ok.impl)).toBe(true);
    expect(ok.calls[0]).toMatchObject({
      url: "https://webflow.com/oauth/revoke_authorization",
      body: { client_id: "client-123", client_secret: "secret-FAKE", access_token: "tok-FAKE" },
    });
    expect(await revokeWebflowToken(CONFIG, "tok-FAKE", fakeFetch({ status: 400, body: {} }).impl)).toBe(false);
  });
});

describe("summarizeSite", () => {
  it("names the site and lists custom domains before webflow.io", () => {
    expect(
      summarizeSite({ id: "s1", displayName: "Shop", shortName: "shop-1", customDomains: [{ url: "shop.example.com" }, {}] }),
    ).toEqual({ id: "s1", name: "Shop", domains: ["shop.example.com", "shop-1.webflow.io"] });
    expect(summarizeSite({ id: "s2" })).toEqual({ id: "s2", name: "s2", domains: [] });
  });
});

describe("webflowClient", () => {
  it("sends the token and lists sites", async () => {
    const { impl, calls } = fakeFetch({ status: 200, body: { sites: [{ id: "s1", displayName: "Shop" }] } });
    expect(await webflowClient("tok-FAKE", impl).listSites()).toEqual([{ id: "s1", displayName: "Shop" }]);
    expect(calls[0]).toMatchObject({ url: "https://api.webflow.com/v2/sites", method: "GET" });
    expect(calls[0]!.headers.authorization).toBe("Bearer tok-FAKE");
  });

  it("reuses the loader already registered on a site", async () => {
    const { impl, calls } = fakeFetch({
      status: 200,
      body: { registeredScripts: [{ id: "gopaylocal", displayName: WEBFLOW_LOADER_NAME, version: WEBFLOW_LOADER_VERSION }] },
    });
    expect(await webflowClient("tok-FAKE", impl).ensureLoader("s1")).toBe("gopaylocal");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.webflow.com/v2/sites/s1/registered_scripts");
  });

  it("registers the loader when the site has no copy of this version", async () => {
    const { impl, calls } = fakeFetch(
      { status: 200, body: { registeredScripts: [{ id: "old", displayName: WEBFLOW_LOADER_NAME, version: "0.9.0" }] } },
      { status: 201, body: { id: "gopaylocal" } },
    );
    expect(await webflowClient("tok-FAKE", impl).ensureLoader("s1")).toBe("gopaylocal");
    expect(calls[1]).toMatchObject({
      url: "https://api.webflow.com/v2/sites/s1/registered_scripts/inline",
      method: "POST",
      body: { sourceCode: WEBFLOW_LOADER_SOURCE, version: WEBFLOW_LOADER_VERSION, displayName: WEBFLOW_LOADER_NAME, canCopy: false },
    });
  });

  it("applies the loader alone, in the footer, with its attributes", async () => {
    const { impl, calls } = fakeFetch({ status: 200, body: { scripts: [] } });
    await webflowClient("tok-FAKE", impl).applyLoader("s1", "gopaylocal", { "data-gopaylocal-key": KEY });
    expect(calls[0]).toMatchObject({
      url: "https://api.webflow.com/v2/sites/s1/custom_code",
      method: "PUT",
      body: { scripts: [{ id: "gopaylocal", location: "footer", version: WEBFLOW_LOADER_VERSION, attributes: { "data-gopaylocal-key": KEY } }] },
    });
  });

  it("counts a site that is gone as removed", async () => {
    const { impl, calls } = fakeFetch({ status: 404, body: { message: "Site not found" } });
    await webflowClient("tok-FAKE", impl).removeCode("s1");
    expect(calls[0]).toMatchObject({ url: "https://api.webflow.com/v2/sites/s1/custom_code", method: "DELETE" });
  });

  it("throws WebflowAuthError when Webflow refuses the token, and keeps Webflow's message otherwise", async () => {
    await expect(webflowClient("tok", fakeFetch({ status: 401 }).impl).listSites()).rejects.toBeInstanceOf(WebflowAuthError);
    const err = await webflowClient("tok", fakeFetch({ status: 400, body: { message: "Bad version" } }).impl)
      .applyLoader("s1", "id", {})
      .catch((e) => e);
    expect(err).toBeInstanceOf(WebflowError);
    expect(err.message).toBe("Bad version");
  });

  it("puts the site id in the path safely", async () => {
    const { impl, calls } = fakeFetch({ status: 200, body: { id: "a/b" } });
    await webflowClient("tok", impl).getSite("a/b");
    expect(calls[0]!.url).toBe("https://api.webflow.com/v2/sites/a%2Fb");
  });
});

describe("removeWebflowEverywhere", () => {
  const env = createTestBindings({ WEBFLOW_CLIENT_ID: "client-123", WEBFLOW_CLIENT_SECRET: "secret-FAKE" });
  const sites = [
    { siteId: "s1", siteName: "One" },
    { siteId: "s2", siteName: "Two" },
  ];

  it("removes the code from every site, then revokes the token", async () => {
    const tokenEnc = await encrypt("tok-FAKE", env.TOKEN_ENCRYPTION_KEY ?? env.BETTER_AUTH_SECRET);
    const { impl, calls } = fakeFetch({ status: 204 }, { status: 204 }, { status: 200, body: { did_revoke: true } });
    expect(await removeWebflowEverywhere(env, tokenEnc, sites, impl)).toEqual({ notRemoved: [], revoked: true });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "DELETE https://api.webflow.com/v2/sites/s1/custom_code",
      "DELETE https://api.webflow.com/v2/sites/s2/custom_code",
      "POST https://webflow.com/oauth/revoke_authorization",
    ]);
  });

  it("stops at a refused token and reports the sites left", async () => {
    const tokenEnc = await encrypt("tok-FAKE", env.TOKEN_ENCRYPTION_KEY ?? env.BETTER_AUTH_SECRET);
    const { impl, calls } = fakeFetch({ status: 401 });
    expect(await removeWebflowEverywhere(env, tokenEnc, sites, impl)).toEqual({ notRemoved: sites, revoked: false });
    expect(calls).toHaveLength(1);
  });

  it("keeps going past a site Webflow couldn't change", async () => {
    const tokenEnc = await encrypt("tok-FAKE", env.TOKEN_ENCRYPTION_KEY ?? env.BETTER_AUTH_SECRET);
    const { impl } = fakeFetch({ status: 500 }, { status: 204 }, { status: 200, body: { did_revoke: true } });
    expect(await removeWebflowEverywhere(env, tokenEnc, sites, impl)).toEqual({ notRemoved: [sites[0]], revoked: true });
  });
});
