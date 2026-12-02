import type { Metadata } from "next";

import { PublicFaqPage } from "@/components/seo/public-discovery-pages";
import { absolutePublicUrl } from "@/lib/seo/public-pages";

const title = "Frequently asked questions";
const description = "Answers about the contract catalogue, guided intake, risk review, and plan availability.";

export function generateMetadata(): Metadata {
  return {
    title,
    description,
    alternates: { canonical: "/faq" },
    openGraph: { title, description, url: absolutePublicUrl("/faq", process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

export default function FaqPage() {
  return <PublicFaqPage />;
}
