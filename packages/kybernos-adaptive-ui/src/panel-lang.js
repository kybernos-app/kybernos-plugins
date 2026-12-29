/** True when the product page is in French (« kybernos » is the French of this product). */
export const panelFrench = () => /^(fr|kybernos)/i.test(globalThis.document?.documentElement?.lang ?? "")
export const wt = (fr, en) => (panelFrench() ? fr : en)
export const panelLocale = () => (panelFrench() ? "fr-FR" : "en-US")
/** Localize definition labels only. Plain names belong to the person. */
export const panelWord = (text) => typeof text === "string" ? text : wt(text?.fr ?? text?.en, text?.en ?? text?.fr) ?? ""
