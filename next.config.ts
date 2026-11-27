import type { NextConfig } from 'next'

// Isolated verification runs (scripts/verify) build into their own dir with their own tsconfig, so they never
// collide with a developer's `pnpm dev` or with each other. Unset for everyone else.
const verifyDistDir = process.env.VERIFY_DIST_DIR

const nextConfig: NextConfig = {
  serverExternalPackages: ['@libsql/client', 'libsql'],
  // Image creatives are up to 10 MB (#9); the default Server Action body limit is 1 MB.
  // Source document PDFs are up to 25 MB (#10), so the shared limit is the larger of the two.
  experimental: { serverActions: { bodySizeLimit: '26mb' } },
  ...(verifyDistDir
    ? { distDir: verifyDistDir, typescript: { tsconfigPath: process.env.VERIFY_TSCONFIG } }
    : {}),
}

export default nextConfig
