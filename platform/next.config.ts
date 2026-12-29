import type { NextConfig } from 'next'
const config: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
  outputFileTracingIncludes: { '/**': ['./db/migrations/*.sql', '../CHANGELOG.md'] },
  outputFileTracingRoot: new URL('..', import.meta.url).pathname,
  turbopack: { root: new URL('..', import.meta.url).pathname },
}
export default config
