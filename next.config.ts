import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Authenticated dashboard + Prisma — fully dynamic for MVP.
  // Re-enable cacheComponents later with Suspense boundaries where useful.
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
