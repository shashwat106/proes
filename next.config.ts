import type { NextConfig } from "next";

// Every page depends on who is signed in, so nothing is prerendered or cached between users.
const nextConfig: NextConfig = {
  poweredByHeader: false,
};

export default nextConfig;
