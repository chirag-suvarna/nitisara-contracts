export type OAuthTab = {
  closed: boolean;
  opener: unknown;
  location: { href: string; assign(url: string): void };
  close(): void;
};

export type OAuthTabOpener = (url: string, target: string) => OAuthTab | null;

export function openOAuthTab(open: OAuthTabOpener): OAuthTab | null {
  let tab: OAuthTab | null;
  try {
    tab = open("about:blank", "_blank");
  } catch {
    return null;
  }
  if (!tab || tab.closed) return null;
  tab.opener = null;
  return tab;
}
