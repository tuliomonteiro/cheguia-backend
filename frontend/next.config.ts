import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emit a plain HTML/JS bundle: every route in this app is a client
  // component with no server dependency, so it ships as static files and
  // needs no Node process at runtime.
  output: "export",
  // Emit `login/index.html` instead of `login.html`, so a direct visit or a
  // refresh on /login resolves on any static host without rewrite rules.
  trailingSlash: true,
};

export default nextConfig;
