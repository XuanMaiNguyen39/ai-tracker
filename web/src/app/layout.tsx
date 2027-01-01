import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = { title: { default: "AI Tracker", template: "%s | AI Tracker" }, robots: { index: false, follow: false } };

// Served from this site, so no visit is reported to a font company. Both have an open licence, kept beside the files.
const serif = localFont({
  src: [{ path: "../fonts/gelasio-latin-400-normal.woff2", weight: "400", style: "normal" }, { path: "../fonts/gelasio-latin-400-italic.woff2", weight: "400", style: "italic" }],
  variable: "--serif",
  adjustFontFallback: false, // signs these files lack, such as arrows, then come from the same font as in the approved design
});
const sans = localFont({
  src: [
    { path: "../fonts/source-sans-3-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../fonts/source-sans-3-latin-400-italic.woff2", weight: "400", style: "italic" },
    { path: "../fonts/source-sans-3-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--sans",
  adjustFontFallback: false,
});

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
