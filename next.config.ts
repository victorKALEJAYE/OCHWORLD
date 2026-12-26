import type { NextConfig } from "next";

/**
 * Baseline security headers for every response.
 * A full Content-Security-Policy for scripts needs nonces (Next.js inline
 * scripts) and is planned for Phase 7; the directives below are safe today.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Location: this site only, never embedded pages (owner, 26 Dec 2026). The browser still asks each visitor.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    // Property photos are served from Supabase Storage public buckets.
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" }],
  },
  // The map is the only Explore page (owner, 26 Dec 2026): old district and guide links open it instead.
  async redirects() {
    return [
      { source: "/areas/map", destination: "/areas", permanent: false },
      { source: "/areas/districts", destination: "/areas", permanent: false },
      { source: "/areas/master-plan", destination: "/areas?tab=fct", permanent: false },
      { source: "/areas/attractions", destination: "/areas?tab=landmarks", permanent: false },
      { source: "/areas/:slug", destination: "/areas?area=:slug", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
