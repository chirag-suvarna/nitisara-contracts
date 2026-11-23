import type { MetadataRoute } from "next";

import { absolutePublicUrl, publicPagePaths } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const content = await loadPublicProductContent();
  return publicPagePaths(content.catalog).map((path) => ({
    url: absolutePublicUrl(path, process.env.NEXT_PUBLIC_SITE_URL),
  }));
}
