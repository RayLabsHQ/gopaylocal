// ── Webflow ─────────────────────────────────────────────────────────────────
// Adds the banner to Webflow sites through GoPayLocal's Webflow app, so a
// merchant doesn't paste code into Webflow (routes/webflow.ts).
//
// Webflow only lets an app put code on a site as a "registered script": a
// fixed, versioned piece of JavaScript (Webflow hosts it), applied to a site
// with attributes. So the script here is a small loader that is the same for
// everyone; the public key, product and storage setting travel as attributes
// on its <script> tag, and the loader adds the usual banner tag from them.
// Changing a site's settings re-applies the loader with new attributes; only
// a change to the loader itself needs a new WEBFLOW_LOADER_VERSION.
//
// Webflow reference: https://developers.webflow.com/data/docs/custom-code
// (OAuth: https://developers.webflow.com/data/reference/oauth-app). Changes
// show on a site once its owner publishes it in Webflow; GoPayLocal never
// publishes, since publishing pushes every staged change live.

import type { Bindings } from "../bindings";
import { decrypt, tokenEncryptionSecret } from "../lib/crypto";
import { appUrlFor } from "../lib/email";
import { errorSummary } from "../lib/log";
import { hmacSha256Hex, timingSafeEqual } from "../lib/webhook-verify";

const AUTHORIZE_URL = "https://webflow.com/oauth/authorize";
const TOKEN_URL = "https://api.webflow.com/oauth/access_token";
const REVOKE_URL = "https://webflow.com/oauth/revoke_authorization";
const API_BASE = "https://api.webflow.com/v2";

/** Read the sites the Webflow user chose, read and write the app's scripts on them. */
export const WEBFLOW_SCOPES = ["sites:read", "custom_code:read", "custom_code:write"] as const;

/** Where Webflow sends the browser back: a dashboard page that posts the code to the API. */
export const WEBFLOW_CALLBACK_PATH = "/dashboard/integrations/webflow";

export const WEBFLOW_LOADER_NAME = "GoPayLocal";
export const WEBFLOW_LOADER_VERSION = "1.0.0";

/**
 * The loader Webflow hosts and adds before </body> (no <script> tags: Webflow
 * adds them; Webflow's limit is 2,000 characters). It reads its own
 * attributes, checks them the way the banner would, and adds the banner tag
 * the docs show. It does nothing when the page already has a banner tag (a
 * merchant who also pasted the snippet would otherwise get two).
 */
export const WEBFLOW_LOADER_SOURCE = `(function () {
  var d = document;
  var s = d.currentScript;
  if (!s || !s.getAttribute("data-gopaylocal-key")) s = d.querySelector("script[data-gopaylocal-key]");
  if (!s || d.querySelector('script[src*="/v1/banner/script.js"]')) return;
  var key = s.getAttribute("data-gopaylocal-key") || "";
  var api = (s.getAttribute("data-gopaylocal-api") || "").replace(/\\/+$/, "");
  var product = s.getAttribute("data-gopaylocal-product");
  if (!/^gpl_pk_[a-f0-9]{64}$/.test(key) || !/^https:\\/\\/[^\\/?#\\s]+(\\/[^?#\\s]*)?$/.test(api)) return;
  var b = d.createElement("script");
  b.src = api + "/v1/banner/script.js?key=" + key;
  b.async = true;
  if (product && /^[A-Za-z0-9_-]{1,64}$/.test(product)) b.setAttribute("data-product", product);
  if (s.getAttribute("data-gopaylocal-no-storage") === "true") b.setAttribute("data-no-storage", "");
  (d.body || d.head).appendChild(b);
})();`;

export interface LoaderSettings {
  publicKey: string;
  /** This API's public address, https, no trailing slash. */
  apiBase: string;
  productId: string | null;
  noStorage: boolean;
}

/** The attributes the loader reads (see WEBFLOW_LOADER_SOURCE). */
export function loaderAttributes(settings: LoaderSettings): Record<string, string> {
  const attributes: Record<string, string> = {
    "data-gopaylocal-key": settings.publicKey,
    "data-gopaylocal-api": settings.apiBase,
  };
  if (settings.productId) attributes["data-gopaylocal-product"] = settings.productId;
  if (settings.noStorage) attributes["data-gopaylocal-no-storage"] = "true";
  return attributes;
}

// ── Configuration ───────────────────────────────────────────────────────────

export interface WebflowConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/**
 * The Webflow app's settings, or null when this deployment has none: both
 * WEBFLOW_* values and a dashboard address (the redirect URI is on it).
 */
export function webflowConfig(
  env: Pick<Bindings, "WEBFLOW_CLIENT_ID" | "WEBFLOW_CLIENT_SECRET" | "APP_BASE_URL" | "SELF_HOSTED">,
): WebflowConfig | null {
  const appUrl = appUrlFor(env);
  if (!env.WEBFLOW_CLIENT_ID || !env.WEBFLOW_CLIENT_SECRET || !appUrl) return null;
  return {
    clientId: env.WEBFLOW_CLIENT_ID,
    clientSecret: env.WEBFLOW_CLIENT_SECRET,
    redirectUri: `${appUrl.replace(/\/+$/, "")}${WEBFLOW_CALLBACK_PATH}`,
  };
}

export function webflowAuthorizeUrl(config: WebflowConfig, state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: WEBFLOW_SCOPES.join(" "),
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

// ── OAuth state ─────────────────────────────────────────────────────────────
// Binds an authorization to the workspace and person who started it, for 15
// minutes (as long as Webflow's code lasts). The callback refuses a code
// without a matching state, so nobody can connect their Webflow account to
// someone else's workspace with a link.

const STATE_TTL_SECONDS = 15 * 60;
const STATE_CONTEXT = "gopaylocal-webflow-oauth-state";

function base64UrlEncode(text: string): string {
  let bin = "";
  for (const byte of new TextEncoder().encode(text)) bin += String.fromCharCode(byte);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const bin = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  } catch {
    return null;
  }
}

export interface StateSubject {
  orgId: string;
  userId: string;
}

export async function signWebflowState(secret: string, subject: StateSubject, now = Date.now()): Promise<string> {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  const payload = base64UrlEncode(
    JSON.stringify({ o: subject.orgId, u: subject.userId, e: Math.floor(now / 1000) + STATE_TTL_SECONDS, n: nonce }),
  );
  return `${payload}.${await hmacSha256Hex(secret, `${STATE_CONTEXT}.${payload}`)}`;
}

/** True when `state` was signed here for this workspace and person, and hasn't expired. */
export async function verifyWebflowState(
  secret: string,
  state: string,
  expected: StateSubject,
  now = Date.now(),
): Promise<boolean> {
  const [payload, signature, extra] = state.split(".");
  if (!payload || !signature || extra !== undefined) return false;
  if (!timingSafeEqual(signature, await hmacSha256Hex(secret, `${STATE_CONTEXT}.${payload}`))) return false;
  const json = base64UrlDecode(payload);
  if (!json) return false;
  let claims: { o?: unknown; u?: unknown; e?: unknown };
  try {
    claims = JSON.parse(json);
  } catch {
    return false;
  }
  return (
    claims.o === expected.orgId &&
    claims.u === expected.userId &&
    typeof claims.e === "number" &&
    claims.e > Math.floor(now / 1000)
  );
}

// ── Errors ──────────────────────────────────────────────────────────────────

export class WebflowError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "WebflowError";
    this.status = status;
  }
}

/** Webflow refused the token itself: the app was removed or the token ended. */
export class WebflowAuthError extends WebflowError {
  constructor() {
    super("Webflow no longer accepts GoPayLocal's access", 401);
    this.name = "WebflowAuthError";
  }
}

async function errorFrom(res: Response): Promise<WebflowError> {
  if (res.status === 401) return new WebflowAuthError();
  let message = `Webflow answered ${res.status}`;
  try {
    const body = (await res.json()) as { message?: unknown; msg?: unknown };
    const text = typeof body.message === "string" ? body.message : typeof body.msg === "string" ? body.msg : null;
    if (text) message = text.slice(0, 200);
  } catch {
    // Not JSON; keep the status.
  }
  return new WebflowError(message, res.status);
}

type FetchLike = typeof fetch;

// ── OAuth calls ─────────────────────────────────────────────────────────────

/** Trades the code Webflow sent back for an access token. */
export async function exchangeWebflowCode(config: WebflowConfig, code: string, fetchImpl: FetchLike = fetch): Promise<string> {
  const res = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri,
    }),
  });
  if (!res.ok) {
    const err = await errorFrom(res);
    // A refused code is not a refused token: never report it as "reconnect".
    throw new WebflowError(err.message, res.status === 401 ? 400 : res.status);
  }
  const body = (await res.json().catch(() => null)) as { access_token?: unknown } | null;
  if (!body || typeof body.access_token !== "string" || body.access_token.length === 0) {
    throw new WebflowError("Webflow didn't return an access token", 502);
  }
  return body.access_token;
}

/** Ends the token at Webflow. True when Webflow confirmed it. */
export async function revokeWebflowToken(config: WebflowConfig, token: string, fetchImpl: FetchLike = fetch): Promise<boolean> {
  const res = await fetchImpl(REVOKE_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, access_token: token }),
  });
  if (!res.ok) return false;
  const body = (await res.json().catch(() => null)) as { did_revoke?: unknown } | null;
  return body?.did_revoke === true;
}

// ── Site calls ──────────────────────────────────────────────────────────────

export interface WebflowSite {
  id: string;
  displayName?: string;
  shortName?: string;
  customDomains?: { url?: string }[];
}

export interface SiteSummary {
  id: string;
  name: string;
  /** Custom domains first, then the site's webflow.io address. */
  domains: string[];
}

export function summarizeSite(site: WebflowSite): SiteSummary {
  const domains = (site.customDomains ?? []).map((d) => d.url).filter((url): url is string => typeof url === "string" && url.length > 0);
  if (site.shortName) domains.push(`${site.shortName}.webflow.io`);
  return { id: site.id, name: site.displayName || site.shortName || site.id, domains };
}

export function webflowClient(token: string, fetchImpl: FetchLike = fetch) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetchImpl(`${API_BASE}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw await errorFrom(res);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  const site = (siteId: string) => `/sites/${encodeURIComponent(siteId)}`;

  return {
    async listSites(): Promise<WebflowSite[]> {
      return (await call<{ sites?: WebflowSite[] }>("GET", "/sites"))?.sites ?? [];
    },

    getSite(siteId: string): Promise<WebflowSite> {
      return call<WebflowSite>("GET", site(siteId));
    },

    /** The loader's id on this site, registering it there the first time. */
    async ensureLoader(siteId: string): Promise<string> {
      const list = await call<{ registeredScripts?: { id?: string; displayName?: string; version?: string }[] }>(
        "GET",
        `${site(siteId)}/registered_scripts`,
      );
      const existing = list?.registeredScripts?.find(
        (s) => s.displayName === WEBFLOW_LOADER_NAME && s.version === WEBFLOW_LOADER_VERSION && s.id,
      );
      if (existing?.id) return existing.id;
      const created = await call<{ id?: string }>("POST", `${site(siteId)}/registered_scripts/inline`, {
        sourceCode: WEBFLOW_LOADER_SOURCE,
        version: WEBFLOW_LOADER_VERSION,
        displayName: WEBFLOW_LOADER_NAME,
        canCopy: false,
      });
      if (!created?.id) throw new WebflowError("Webflow didn't return the script's id", 502);
      return created.id;
    },

    /** Sets the app's code on the site to the loader alone (Webflow replaces the app's whole set). */
    async applyLoader(siteId: string, scriptId: string, attributes: Record<string, string>): Promise<void> {
      await call("PUT", `${site(siteId)}/custom_code`, {
        scripts: [{ id: scriptId, location: "footer", version: WEBFLOW_LOADER_VERSION, attributes }],
      });
    },

    /** Removes everything the app applied to the site. A site that is gone counts as done. */
    async removeCode(siteId: string): Promise<void> {
      try {
        await call("DELETE", `${site(siteId)}/custom_code`);
      } catch (err) {
        if (err instanceof WebflowError && err.status === 404) return;
        throw err;
      }
    },
  };
}

export type WebflowClient = ReturnType<typeof webflowClient>;

// ── Removing everything ─────────────────────────────────────────────────────

export interface RemovalResult {
  /** Sites whose code couldn't be removed: the merchant has to remove it in Webflow. */
  notRemoved: { siteId: string; siteName: string }[];
  revoked: boolean;
}

/**
 * Removes the loader from each site, then ends the token. Used when a
 * workspace disconnects Webflow and when it is deleted. Never throws; a
 * refused token stops the site calls (they would all be refused too).
 */
export async function removeWebflowEverywhere(
  env: Bindings,
  accessTokenEnc: string,
  sites: { siteId: string; siteName: string }[],
  fetchImpl: FetchLike = fetch,
): Promise<RemovalResult> {
  let token: string;
  try {
    token = await decrypt(accessTokenEnc, tokenEncryptionSecret(env));
  } catch (err) {
    console.error("webflow: couldn't decrypt the access token", { error: errorSummary(err) });
    return { notRemoved: sites, revoked: false };
  }
  const client = webflowClient(token, fetchImpl);
  const notRemoved: RemovalResult["notRemoved"] = [];
  let refused = false;
  for (const s of sites) {
    if (refused) {
      notRemoved.push(s);
      continue;
    }
    try {
      await client.removeCode(s.siteId);
    } catch (err) {
      if (err instanceof WebflowAuthError) refused = true;
      console.error("webflow: couldn't remove the banner from a site", { status: err instanceof WebflowError ? err.status : null });
      notRemoved.push(s);
    }
  }
  const config = webflowConfig(env);
  let revoked = false;
  if (config && !refused) {
    revoked = await revokeWebflowToken(config, token, fetchImpl).catch((err) => {
      console.error("webflow: couldn't revoke the access token", { error: errorSummary(err) });
      return false;
    });
  }
  return { notRemoved, revoked };
}
