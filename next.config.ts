import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['@libsql/client', 'libsql'],
  // Image creatives are up to 10 MB (#9); the default Server Action body limit is 1 MB.
  experimental: { serverActions: { bodySizeLimit: '11mb' } },
}

export default nextConfig
