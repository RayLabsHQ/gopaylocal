import { describe, expect, it } from "vitest"
import { DEFAULT_API_BASE, buildSnippet, normalizeApiBase, parseSnippet, settingsProblem } from "./snippet"

// Made-up keys.
const KEY = "gpl_pk_" + "0123456789abcdef".repeat(4)
const SECRET = "gpl_sk_" + "0123456789abcdef".repeat(4)

describe("settingsProblem", () => {
    const ok = { publicKey: KEY, productId: "", apiBase: "" }

    it("accepts a public key with or without a product", () => {
        expect(settingsProblem(ok)).toBeNull()
        expect(settingsProblem({ ...ok, productId: "01JABCDEFGHJKMNPQRSTVWXYZ0" })).toBeNull()
        expect(settingsProblem({ ...ok, publicKey: `  ${KEY}  ` })).toBeNull()
    })

    it("refuses a secret key, with its own message", () => {
        expect(settingsProblem({ ...ok, publicKey: SECRET })).toMatch(/secret key/)
        expect(settingsProblem({ ...ok, publicKey: " GPL_SK_abc" })).toMatch(/secret key/)
    })

    it("refuses anything else", () => {
        expect(settingsProblem({ ...ok, publicKey: "" })).toMatch(/public key/)
        expect(settingsProblem({ ...ok, publicKey: "gpl_pk_123" })).toMatch(/public key/)
        expect(settingsProblem({ ...ok, productId: 'prod"><script>' })).toMatch(/product id/)
        expect(settingsProblem({ ...ok, apiBase: "http://ppp.example.com" })).toMatch(/https/)
    })
})

describe("normalizeApiBase", () => {
    it("defaults to the hosted API and trims a trailing slash", () => {
        expect(normalizeApiBase("")).toBe(DEFAULT_API_BASE)
        expect(normalizeApiBase("https://ppp.example.com/api/")).toBe("https://ppp.example.com/api")
        expect(normalizeApiBase("https://PPP.example.com:8443")).toBe("https://ppp.example.com:8443")
    })

    it("refuses http, queries, fragments, credentials and junk", () => {
        for (const bad of ["http://ppp.example.com", "https://ppp.example.com/?a=1", "https://ppp.example.com/#x", "https://u:p@ppp.example.com", "not a url"]) {
            expect(normalizeApiBase(bad)).toBeNull()
        }
    })
})

describe("buildSnippet and parseSnippet", () => {
    it("builds the tag the docs show", () => {
        expect(buildSnippet({ publicKey: KEY, productId: "prod_abc123", noStorage: false, apiBase: DEFAULT_API_BASE })).toBe(
            `<script src="https://api.gopaylocal.com/v1/banner/script.js?key=${KEY}" data-product="prod_abc123" async></script>`,
        )
        expect(buildSnippet({ publicKey: KEY, productId: "", noStorage: true, apiBase: DEFAULT_API_BASE })).toBe(
            `<script src="https://api.gopaylocal.com/v1/banner/script.js?key=${KEY}" data-no-storage async></script>`,
        )
    })

    it("reads back what it built", () => {
        for (const settings of [
            { publicKey: KEY, productId: "prod_abc123", noStorage: false, apiBase: DEFAULT_API_BASE },
            { publicKey: KEY, productId: "", noStorage: true, apiBase: "https://ppp.example.com/api" },
        ]) {
            expect(parseSnippet(buildSnippet(settings))).toEqual(settings)
        }
    })

    it("ignores code it didn't write", () => {
        expect(parseSnippet(null)).toBeNull()
        expect(parseSnippet("")).toBeNull()
        expect(parseSnippet('<script src="https://example.com/other.js"></script>')).toBeNull()
        expect(parseSnippet('<script src="https://api.gopaylocal.com/v1/banner/script.js?key=nope"></script>')).toBeNull()
    })
})
