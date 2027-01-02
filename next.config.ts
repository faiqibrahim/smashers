import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    // Which build this is (Netlify's commit + deploy id, else the build time): the
    // installed app compares it with /api/version to offer "New version ready".
    NEXT_PUBLIC_BUILD_ID: process.env.DEPLOY_ID || process.env.COMMIT_REF || String(Date.now()),
  },
};

export default nextConfig;
