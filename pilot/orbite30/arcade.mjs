// Arcade V1 deliberately cannot initiate an external checkout.
delete process.env.STRIPE_SECRET_KEY
delete process.env.STRIPE_WEBHOOK_SECRET
process.env.PICO_ARCADE='1'
process.env.PICO_PORT=process.env.PICO_PORT||'4390'
process.env.KYBERNOS_SKILL_USAGE='0'
await import('./v3/server.mjs')
