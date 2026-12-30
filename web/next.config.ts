import type { NextConfig } from "next";

const headers = [
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
];

export default {
  poweredByHeader: false,
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  headers: async () => [{ source: "/:path*", headers }],
} satisfies NextConfig;
