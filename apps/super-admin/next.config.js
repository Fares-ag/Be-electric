/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@beelectric/ui', '@beelectric/supabase'],
  output: 'standalone',
  poweredByHeader: false,
  compress: true,
  productionBrowserSourceMaps: false,
  images: {
    deviceSizes: [640, 750, 828, 1080, 1200],
    imageSizes: [16, 32, 48, 64, 96, 128],
    formats: ['image/avif', 'image/webp'],
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  async headers() {
    const security = [
      { key: 'X-DNS-Prefetch-Control', value: 'on' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), payment=()',
      },
    ];
    const staticCache =
      process.env.NODE_ENV === 'production'
        ? [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]
        : [{ key: 'Cache-Control', value: 'no-store' }];
    return [
      { source: '/:path*', headers: security },
      { source: '/_next/static/:path*', headers: staticCache },
    ];
  },
};

module.exports = nextConfig;
