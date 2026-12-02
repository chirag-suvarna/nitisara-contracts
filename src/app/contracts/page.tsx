import type { Metadata } from "next";

import { PublicContractsPage } from "@/components/seo/public-discovery-pages";
import { absolutePublicUrl } from "@/lib/seo/public-pages";

const title = "Contract library";
const description = "Browse the active contract catalogue and read each template before starting the intake.";

export function generateMetadata(): Metadata {
  return {
    title,
    description,
    alternates: { canonical: "/contracts" },
    openGraph: { title, description, url: absolutePublicUrl("/contracts", process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

export default function ContractsPage() {
  return <PublicContractsPage />;
}
