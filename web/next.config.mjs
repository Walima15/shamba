import path from "path";
import { fileURLToPath } from "url";

const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The repo root also has a lockfile. Trace from there so the shared sdk stays in the build.
  outputFileTracingRoot: path.join(root, ".."),
  webpack: (config) => {
    config.resolve.alias["@sdk"] = path.join(root, "../sdk/src");
    config.resolve.fallback = { ...(config.resolve.fallback ?? {}), fs: false, os: false, path: false };
    return config;
  },
};

export default nextConfig;
