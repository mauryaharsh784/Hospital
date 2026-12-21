import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE === 'true' ? 'true' : 'false' },
  distDir: process.env.NCH_E2E === '1' ? '.next-e2e' : '.next',
  webpack(config) { if (process.env.NCH_E2E === '1') config.cache = false; return config; },
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname, '../..'),
  transpilePackages: ['@niramaya/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
