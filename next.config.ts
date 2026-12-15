import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

// While developing, let phones and laptops on the same Wi-Fi open the app at this laptop's address
// (for example http://10.47.250.242:3000). Read the addresses at start-up, since Wi-Fi hands out new ones.
const lanAddresses = Object.values(networkInterfaces())
  .flat()
  .filter((a) => a && a.family === "IPv4" && !a.internal)
  .map((a) => a!.address);

// Every page depends on who is signed in, so nothing is prerendered or cached between users.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // 127.0.0.1 must be listed too: once the server listens on every address, Next.js stops trusting it by default.
  allowedDevOrigins: ["127.0.0.1", ...lanAddresses],
};

export default nextConfig;
