import type { MetadataRoute } from "next";

import { absolutePublicUrl, publicSitemapPaths } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const content = await loadPublicProductContent();
  const paths = publicSitemapPaths(content);
  if (!paths) throw new Error("The public product catalogue is unavailable for sitemap generation.");
  return paths.map((path) => ({
    url: absolutePublicUrl(path, process.env.NEXT_PUBLIC_SITE_URL),
  }));
}
