import type { Metadata } from "next";

import { PublicHowItWorksPage } from "@/components/seo/public-discovery-pages";
import { absolutePublicUrl } from "@/lib/seo/public-pages";

const title = "How it works";
const description = "See how the guided agreement workflow uses the terms you provide.";

export function generateMetadata(): Metadata {
  return {
    title,
    description,
    alternates: { canonical: "/how-it-works" },
    openGraph: { title, description, url: absolutePublicUrl("/how-it-works", process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

export default function HowItWorksPage() {
  return <PublicHowItWorksPage />;
}
