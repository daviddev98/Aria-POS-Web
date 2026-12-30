import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["exceljs"],
  outputFileTracingIncludes: {
    "/**": ["./prisma/demo-seed.db"],
  },
};

export default nextConfig;
