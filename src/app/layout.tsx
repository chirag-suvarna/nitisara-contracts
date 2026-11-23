import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import { projectSlugLabel } from "@/lib/config/slug";
import { publicSiteOrigin } from "@/lib/seo/public-pages";
import { THEME_BOOT } from "@/lib/theme-boot";

import "./globals.css";

const jakarta = localFont({
  src: "./fonts/plus-jakarta-sans.woff2",
  variable: "--font-jakarta",
  weight: "400 800",
});

const newsreader = localFont({
  src: [
    { path: "./fonts/newsreader.woff2", weight: "400 600", style: "normal" },
    { path: "./fonts/newsreader-italic.woff2", weight: "500", style: "italic" },
  ],
  variable: "--font-newsreader",
  adjustFontFallback: "Times New Roman",
});

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const name = projectSlugLabel(process.env.PROJECT_SLUG);
  const description = "Browse practical contract templates, preview each draft, and generate a saved PDF or Word-compatible agreement.";
  return {
    metadataBase: new URL(publicSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL)),
    applicationName: name,
    title: { default: `${name} — Contract templates and drafts`, template: `%s | ${name}` },
    description,
    alternates: { canonical: "/" },
    openGraph: { title: `${name} — Contract templates and drafts`, description, siteName: name, type: "website" },
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${jakarta.variable} ${newsreader.variable}`} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
