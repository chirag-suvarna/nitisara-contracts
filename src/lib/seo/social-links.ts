export const SOCIAL_PLATFORMS = ["Instagram", "LinkedIn", "X", "YouTube", "Facebook", "TikTok"] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export type PublicSocialLink = { platform: SocialPlatform; href: string };

// Add only official profile URLs here. The footer stays clean while this list is empty.
export const PUBLIC_SOCIAL_LINKS: readonly PublicSocialLink[] = [];

const PLATFORM_HOSTS: Readonly<Record<SocialPlatform, readonly string[]>> = {
  Instagram: ["instagram.com"],
  LinkedIn: ["linkedin.com"],
  X: ["x.com", "twitter.com"],
  YouTube: ["youtube.com", "youtu.be"],
  Facebook: ["facebook.com"],
  TikTok: ["tiktok.com"],
};

export function publicSocialLinks(links: readonly PublicSocialLink[] = PUBLIC_SOCIAL_LINKS): PublicSocialLink[] {
  return links.filter(({ platform, href }) => {
    if (!SOCIAL_PLATFORMS.includes(platform) || !href) return false;
    try {
      const url = new URL(href);
      const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
      return url.protocol === "https:"
        && !url.username
        && !url.password
        && PLATFORM_HOSTS[platform].includes(hostname)
        && url.pathname.length > 1;
    } catch {
      return false;
    }
  });
}
