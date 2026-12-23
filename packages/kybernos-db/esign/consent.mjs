// What a signer agrees to, word for word. The host owns the sentence: the page shows the one it was given, and the audit line keeps the text the signer had before them, not a
// reference to a file that may change.
export const CONSENT = Object.freeze({
  en: 'I have read this document, I agree to sign it electronically, and I agree that the signature I give here stands for my handwritten signature.',
  fr: 'J’ai lu ce document, j’accepte de le signer électroniquement, et j’accepte que la signature donnée ici vaille ma signature manuscrite.',
})
export const consentLang = (lang) => (lang === 'fr' ? 'fr' : 'en')
