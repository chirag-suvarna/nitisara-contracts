import type { Metadata } from "next";

import { PublicPricingPage } from "@/components/seo/public-discovery-pages";
import { absolutePublicUrl } from "@/lib/seo/public-pages";

const title = "Pricing";
const description = "Compare plans for preparing contract documents.";

export function generateMetadata(): Metadata {
  return {
    title,
    description,
    alternates: { canonical: "/pricing" },
    openGraph: { title, description, url: absolutePublicUrl("/pricing", process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

export default function PricingPage() {
  return <PublicPricingPage />;
}
