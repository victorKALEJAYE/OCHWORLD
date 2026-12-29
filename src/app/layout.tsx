import type { Metadata, Viewport } from "next";
import { Inter, Montserrat } from "next/font/google";
import "./globals.css";
import { InitialLoader } from "@/frontend/components/brand/initial-loader";
import { RefreshNudge } from "@/frontend/components/layout/refresh-nudge";
import { siteConfig } from "@/shared/config/site";
import { INITIAL_LOADER_SEEN_KEY } from "@/shared/initial-loader";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const montserrat = Montserrat({
  subsets: ["latin"],
  // 300 + italic for the editorial display headline (components/brand/display-heading.tsx).
  weight: ["300", "400", "600", "700", "800"],
  style: ["normal", "italic"],
  variable: "--font-montserrat",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${siteConfig.name} — ${siteConfig.tagline}`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
  icons: { icon: "/brand/ochworld-mark-gold.png", apple: "/brand/ochworld-mark-gold.png" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the inline script may add data-initial-loader before React loads.
    <html lang="en-NG" className={`${inter.variable} ${montserrat.variable}`} suppressHydrationWarning>
      <head>
        {/* Runs before first paint: skip the first-visit loader if it was already shown this session. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(sessionStorage.getItem("${INITIAL_LOADER_SEEN_KEY}"))document.documentElement.dataset.initialLoader="skip"}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh font-sans">
        <InitialLoader />
        <RefreshNudge />
        {children}
      </body>
    </html>
  );
}
