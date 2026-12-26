import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Imágenes del pase de wallet, leídas del disco en el servidor
  outputFileTracingIncludes: { "/*": ["./public/wallet/**/*"] },
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
};

export default nextConfig;
