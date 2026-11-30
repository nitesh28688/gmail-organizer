/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV === "development";

const frameAncestors = [
  "'self'",
  "https://console.linearventures.in",
  "https://admin.nanoliss.com",
  "https://admin.theclosetstory.com",
  "https://admin.gobblebypixie.com",
  "https://admin.sohinirohra.com",
  "https://admin.manecharacter.shop",
  "https://admin.sluinternational.com",
  "https://metareview.linearventures.in",
].join(" ");

const cspHeader = `
  default-src 'self';
  script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""};
  style-src 'self' 'unsafe-inline';
  img-src 'self' blob: data:;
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
