import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "imapflow", "mailparser", "nodemailer"],
};

export default nextConfig;
