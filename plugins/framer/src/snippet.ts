/**
 * The banner's script tag: building it from the plugin's fields, and reading
 * the fields back from the tag the plugin installed.
 */

export const DEFAULT_API_BASE = "https://api.gopaylocal.com"

/** A public key as the dashboard creates them. */
export const PUBLIC_KEY_PATTERN = /^gpl_pk_[a-f0-9]{64}$/
/** A product id as the dashboard shows it. */
export const PRODUCT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export interface BannerSettings {
    publicKey: string
    /** "" for the workspace's default product. */
    productId: string
    noStorage: boolean
    /** Without a trailing slash. */
    apiBase: string
}

/**
 * An API address for a self-hosted GoPayLocal, without a trailing slash, or
 * null when it isn't https or has a query, fragment or credentials. Empty means
 * the hosted service.
 */
export function normalizeApiBase(raw: string): string | null {
    const value = raw.trim()
    if (value === "") return DEFAULT_API_BASE
    let url: URL
    try {
        url = new URL(value)
    } catch {
        return null
    }
    if (url.protocol !== "https:" || url.search || url.hash || url.username || url.password) return null
    return (url.origin + url.pathname).replace(/\/+$/, "")
}

/** What's wrong with the fields, or null. */
export function settingsProblem(input: { publicKey: string; productId: string; apiBase: string }): string | null {
    const key = input.publicKey.trim()
    if (/^\s*gpl_sk_/i.test(key)) {
        return "That is a secret key. Never put it in a website: revoke it in GoPayLocal and use your public key (gpl_pk_…)."
    }
    if (!PUBLIC_KEY_PATTERN.test(key)) return "Paste your public key from GoPayLocal. It starts with gpl_pk_."
    const product = input.productId.trim()
    if (product !== "" && !PRODUCT_ID_PATTERN.test(product)) {
        return "That isn’t a product id. Use letters, digits, _ and - only."
    }
    if (normalizeApiBase(input.apiBase) === null) return "The API address must be an https:// address."
    return null
}

function escapeAttribute(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

/** The script tag for the end of <body>. The settings must have no problem. */
export function buildSnippet(settings: BannerSettings): string {
    const src = `${settings.apiBase}/v1/banner/script.js?key=${encodeURIComponent(settings.publicKey)}`
    const attributes = [`src="${escapeAttribute(src)}"`]
    if (settings.productId) attributes.push(`data-product="${escapeAttribute(settings.productId)}"`)
    if (settings.noStorage) attributes.push("data-no-storage")
    attributes.push("async")
    return `<script ${attributes.join(" ")}></script>`
}

/** The settings in a tag this plugin installed, or null if it isn't one. */
export function parseSnippet(html: string | null | undefined): BannerSettings | null {
    if (!html) return null
    const src = /\bsrc="([^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, "&")
    if (!src) return null
    let url: URL
    try {
        url = new URL(src)
    } catch {
        return null
    }
    const v1 = url.pathname.indexOf("/v1/banner/script.js")
    const publicKey = url.searchParams.get("key") ?? ""
    if (v1 < 0 || !PUBLIC_KEY_PATTERN.test(publicKey)) return null
    return {
        publicKey,
        productId: /\bdata-product="([^"]*)"/.exec(html)?.[1] ?? "",
        noStorage: /\sdata-no-storage[\s>]/.test(html),
        apiBase: url.origin + url.pathname.slice(0, v1),
    }
}
