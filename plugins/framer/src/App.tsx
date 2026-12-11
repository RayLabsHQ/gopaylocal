import { framer, useIsAllowedTo, type CustomCode } from "@framer/plugin"
import { useEffect, useState } from "react"
import { DEFAULT_API_BASE, buildSnippet, normalizeApiBase, parseSnippet, settingsProblem } from "./snippet"
import "./App.css"

framer.showUI({
    position: "top right",
    width: 300,
    height: 470,
})

const LOCATION = "bodyEnd"
const DASHBOARD_URL = "https://app.gopaylocal.com"
const GUIDE_URL = "https://docs.gopaylocal.com/platforms/framer/"

function useCustomCode() {
    const [customCode, setCustomCode] = useState<CustomCode | null>(null)
    useEffect(() => framer.subscribeToCustomCode(setCustomCode), [])
    return customCode
}

export function App() {
    const customCode = useCustomCode()
    const canEdit = useIsAllowedTo("setCustomCode")
    const installed = parseSnippet(customCode?.[LOCATION].html)
    const turnedOff = customCode?.[LOCATION].disabled === true

    const [publicKey, setPublicKey] = useState("")
    const [productId, setProductId] = useState("")
    const [noStorage, setNoStorage] = useState(false)
    const [apiBase, setApiBase] = useState("")
    const [loaded, setLoaded] = useState(false)
    const [busy, setBusy] = useState(false)
    const [touched, setTouched] = useState(false)

    // Fill the form once from what is installed.
    useEffect(() => {
        if (loaded || customCode === null) return
        if (installed) {
            setPublicKey(installed.publicKey)
            setProductId(installed.productId)
            setNoStorage(installed.noStorage)
            setApiBase(installed.apiBase === DEFAULT_API_BASE ? "" : installed.apiBase)
        }
        setLoaded(true)
    }, [customCode, installed, loaded])

    const problem = settingsProblem({ publicKey, productId, apiBase })
    const next =
        problem === null
            ? buildSnippet({
                  publicKey: publicKey.trim(),
                  productId: productId.trim(),
                  noStorage,
                  apiBase: normalizeApiBase(apiBase) ?? DEFAULT_API_BASE,
              })
            : null
    const unchanged = next !== null && next === customCode?.[LOCATION].html

    const save = async () => {
        setTouched(true)
        if (next === null) return
        setBusy(true)
        try {
            await framer.setCustomCode({ html: next, location: LOCATION })
            framer.notify("Saved. Publish your site to show the banner.", { variant: "success" })
        } catch (error) {
            framer.notify(error instanceof Error ? error.message : "Couldn’t save the code.", { variant: "error" })
        } finally {
            setBusy(false)
        }
    }

    const remove = async () => {
        setBusy(true)
        try {
            await framer.setCustomCode({ html: null, location: LOCATION })
            framer.notify("Removed. Publish your site to take the banner off.", { variant: "info" })
        } catch (error) {
            framer.notify(error instanceof Error ? error.message : "Couldn’t remove the code.", { variant: "error" })
        } finally {
            setBusy(false)
        }
    }

    let status = "Not on your site yet."
    if (installed && turnedOff) status = "Added, but turned off in your site settings."
    else if (installed) status = "Added to every page. Changes show once you publish."

    return (
        <main>
            <p className="status">{status}</p>

            <label>
                <span>Public key</span>
                <input
                    value={publicKey}
                    placeholder="gpl_pk_…"
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(e) => setPublicKey(e.target.value)}
                    onBlur={() => setTouched(true)}
                />
            </label>

            <label>
                <span>Product id (optional)</span>
                <input
                    value={productId}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(e) => setProductId(e.target.value)}
                />
            </label>
            <p className="hint">
                Both are on your campaign page in{" "}
                <a href={DASHBOARD_URL} target="_blank" rel="noreferrer">
                    GoPayLocal
                </a>
                . Leave the product empty if you sell one product.
            </p>

            <label className="checkbox">
                <input type="checkbox" checked={noStorage} onChange={(e) => setNoStorage(e.target.checked)} />
                <span>Store nothing in visitors’ browsers</span>
            </label>

            <details>
                <summary>Self-hosted GoPayLocal</summary>
                <label>
                    <span>API address</span>
                    <input
                        value={apiBase}
                        placeholder={DEFAULT_API_BASE}
                        spellCheck={false}
                        onChange={(e) => setApiBase(e.target.value)}
                    />
                </label>
            </details>

            {touched && problem && <p className="error">{problem}</p>}
            {!canEdit && <p className="error">You need edit access to this project to change its custom code.</p>}

            <div className="actions">
                <button
                    className="framer-button-primary"
                    onClick={save}
                    disabled={!canEdit || busy || unchanged || (touched && problem !== null)}
                >
                    {installed ? "Save" : "Add to site"}
                </button>
                {installed && (
                    <button onClick={remove} disabled={!canEdit || busy}>
                        Remove
                    </button>
                )}
            </div>

            <p className="hint">
                Adds the banner script at the end of every page. Visitors see a banner when their country has a discount
                in an active campaign.{" "}
                <a href={GUIDE_URL} target="_blank" rel="noreferrer">
                    Guide
                </a>
            </p>
        </main>
    )
}
