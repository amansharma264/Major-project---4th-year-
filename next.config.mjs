/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['bonjour-service'],
  // Keep the mobile navigation accessible in development.
  devIndicators: false,
};

export default nextConfig;
