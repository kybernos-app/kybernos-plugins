// The first run as the PHONE app shows it (the page carries html.kb-app, set by kybernos-mobile): no opening picture, the language picked on the
// app's own first screen, Back left to the app on the first step and stepping back after it, no keyboard raised over a question. It is the phone part
// of scripts/check-onboarding-live.mjs, which holds the code. SANDBOX ONLY.
//   source scripts/sandbox/env.sh && node scripts/check-onboarding-phone-live.mjs     (KB_SHOT_DIR=/some/dir keeps the screenshots)
process.env.KB_OB_ONLY = 'phone'
await import('./check-onboarding-live.mjs')
