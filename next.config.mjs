import { EMBED_PARENT_ORIGINS } from "./lib/embed-origins.mjs";

/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV === "development";

const frameAncestors = ["'self'", ...EMBED_PARENT_ORIGINS].join(" ");

const cspHeader = `
  default-src 'self';
  script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""};
  style-src 'self' 'unsafe-inline';
  img-src 'self' blob: data: https:;
  font-src 'self';
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors ${frameAncestors};
  upgrade-insecure-requests;
`.replace(/\n/g, " ").replace(/\s{2,}/g, " ").trim();

const nextConfig = {
  output: "standalone",
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: cspHeader },
        ],
      },
    ];
  },
};

export default nextConfig;
