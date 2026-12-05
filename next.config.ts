import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@anchor-lang/core"],
  webpack: (config, { isServer }) => {
    if (!isServer) {
      // @anchor-lang/core's browser build references Node built-ins it never uses in the browser.
      config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false, os: false };
    }
    return config;
  },
};

export default nextConfig;
