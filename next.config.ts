import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import path from 'path';

export default function createNextConfig(phase: string): NextConfig {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.firebase/next-dev' : '.next',
    output: 'standalone',
    outputFileTracingRoot: path.join(__dirname, './'),
    // Type errors must fail the build; they were hiding real runtime bugs.
    typescript: {
      ignoreBuildErrors: false,
    },
    eslint: {
      ignoreDuringBuilds: true,
    },
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'placehold.co',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'images.unsplash.com',
          port: '',
          pathname: '/**',
        },
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**',
        },
      ],
    },
    async headers() {
      return [
        {
          source: '/(.*)',
          headers: [
            {
              key: 'X-Content-Type-Options',
              value: 'nosniff',
            },
            // Production only: the dev preview (Firebase Studio) is served inside an iframe.
            ...(phase === PHASE_DEVELOPMENT_SERVER
              ? []
              : [
                  { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
                  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
                  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
                ]),
            {
              key: 'Referrer-Policy',
              value: 'strict-origin-when-cross-origin',
            },
            {
              key: 'Permissions-Policy',
              value: 'camera=(), microphone=(), geolocation=(self)',
            },
          ],
        },
      ];
    },
  };
}
