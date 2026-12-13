import type { NextConfig } from "next";

const nextConfig: NextConfig = { transpilePackages: ["@lingora/shared", "@lingora/ui", "@lingora/learning-ui"] };
export default nextConfig;
