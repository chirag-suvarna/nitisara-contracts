export function adminEmails(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const emails: string[] = [];
  for (const part of raw.split(",")) {
    const email = part.trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    emails.push(email);
  }
  return emails;
}

export function isAdminEmail(email: string | null | undefined, list: readonly string[]): boolean {
  if (!email) return false;
  return list.includes(email.trim().toLowerCase());
}
