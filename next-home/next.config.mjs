import path from 'node:path';
import { fileURLToPath } from 'node:url';
const directory = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const config = {
  output: 'standalone',
  outputFileTracingRoot: path.resolve(directory, '..'),
  poweredByHeader: false,
  // Return metadata in the head for every client, including plain curl.
  htmlLimitedBots: /.*/,
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 31536000,
    deviceSizes: [640, 828, 1080, 1200, 1920],
    imageSizes: [128, 256, 384],
    qualities: [75, 80],
    remotePatterns: [
      { protocol: 'https', hostname: 'amclub.org.sg', pathname: '/uploads/**' },
      { protocol: 'https', hostname: '*.amclub.org.sg', pathname: '/uploads/**' },
      { protocol: 'https', hostname: '*.azurecontainerapps.io', pathname: '/uploads/**' },
      { protocol: 'https', hostname: '*.blob.core.windows.net', pathname: '/**' },
    ],
  },
  webpack(config, { webpack }) {
    config.resolve.alias['react-router'] = path.join(directory, 'compat/router.tsx');
    config.resolve.alias[path.resolve(directory, '../frontend/src/lib/api.ts')] = path.join(directory, 'compat/api.ts');
    config.resolve.alias[path.resolve(directory, '../frontend/src/lib/image.ts')] = path.join(directory, 'compat/image.ts');
    config.plugins.push(new webpack.DefinePlugin({ 'import.meta.env': JSON.stringify({}) }));
    return config;
  },
  async rewrites() {
    // Local POC convenience; deployed nginx already proxies these routes.
    const origin = process.env.STRAPI_INTERNAL_URL;
    if (!origin) return [];
    return ['/api/:path*', '/uploads/:path*'].map((source) => ({ source, destination: `${origin}${source}` }));
  },
};
export default config;
