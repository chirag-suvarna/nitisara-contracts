import type { MetadataRoute } from "next";

import { absolutePublicUrl } from "@/lib/seo/public-pages";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/callback"] },
    sitemap: absolutePublicUrl("/sitemap.xml", process.env.NEXT_PUBLIC_SITE_URL),
  };
}
