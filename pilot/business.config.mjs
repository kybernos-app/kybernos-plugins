// From the isolated server checkout: env -i HOME="$HOME" PATH="$PATH" node_modules/.bin/vitest run --config /absolute/path/to/pilot/business.config.mjs
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const server = process.cwd()
const root = fileURLToPath(new URL('.', import.meta.url))
if (process.env.TEST_DATABASE_URL || process.env.DATABASE_URL) throw Error('Embedded database only')
export default {
  root,
  cacheDir: join(server, 'node_modules/.vite/business-trial'),
  resolve: { alias: { '@fixture': join(server, 'test/helpers') } },
  server: { fs: { allow: [root, server] } },
  test: { globals: true, globalSetup: [join(server, 'test/global-setup.ts')], include: ['business.integration.mjs', 'authority.integration.mjs', ...(process.env.PILOT_OPERATOR_DRIVER ? ['console_access.integration.mjs'] : [])], testTimeout: 155000 }
}
