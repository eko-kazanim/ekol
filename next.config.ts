import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Photos are shrunk on the phone first (~300 KB); this covers a browser where that fails.
    serverActions: { bodySizeLimit: "4mb" },
  },
  // The label PDF reads its fonts from disk at runtime, which file tracing cannot see.
  outputFileTracingIncludes: {
    "/items/labels/pdf": ["./assets/fonts/*.woff"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
