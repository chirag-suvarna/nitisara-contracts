export type CityIndexRow = readonly [name: string, countryCode: string, region: string];

const regionNames = typeof Intl.DisplayNames === "undefined"
  ? null
  : new Intl.DisplayNames(["en"], { type: "region" });
const countryNameCache = new Map<string, string>();
const countrySearchCache = new Map<string, string>();

export function countryName(countryCode: string): string {
  const code = countryCode.toUpperCase();
  const cached = countryNameCache.get(code);
  if (cached) return cached;
  const name = regionNames?.of(code) || code;
  countryNameCache.set(code, name);
  return name;
}

export function countryFlag(countryCode: string): string {
  const code = countryCode.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "🌐";
  return Array.from(code, (letter) => String.fromCodePoint(127397 + letter.charCodeAt(0))).join("");
}

export function cityAnswer(row: CityIndexRow, maxLength = 160): string {
  const [name, countryCode, region] = row;
  const country = countryName(countryCode);
  const full = [name, region, country].filter(Boolean).join(", ");
  if (full.length <= maxLength) return full;
  const compact = [name, country].filter(Boolean).join(", ");
  if (compact.length <= maxLength) return compact;
  return name.slice(0, maxLength);
}

export function readCityIndex(value: unknown): readonly CityIndexRow[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 300_000) return null;
  // The caller passes its decoded response directly, so reuse the rows after validation.
  for (const row of value) {
    if (!Array.isArray(row) || row.length !== 3) return null;
    const [name, countryCode, region] = row;
    if (typeof name !== "string" || name.trim().length < 2 || name.length > 160 ||
        typeof countryCode !== "string" || !/^[A-Z]{2}$/.test(countryCode) ||
        typeof region !== "string" || region.length > 100) return null;
  }
  return value as readonly CityIndexRow[];
}

function normalizeSearchText(value: string): string {
  const lowercase = value.toLowerCase();
  return /[^\x00-\x7F]/.test(lowercase)
    ? lowercase.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    : lowercase;
}

function countrySearchText(countryCode: string): string {
  const cached = countrySearchCache.get(countryCode);
  if (cached !== undefined) return cached;
  const searchable = normalizeSearchText(countryName(countryCode));
  countrySearchCache.set(countryCode, searchable);
  return searchable;
}

export function searchCityIndex(rows: readonly CityIndexRow[], query: string, limit = 24): readonly CityIndexRow[] {
  const tokens = normalizeSearchText(query.trim()).split(/[\s,]+/).filter(Boolean);
  if (tokens.length === 0) return rows.slice(0, limit);
  const matches: CityIndexRow[] = [];
  for (const row of rows) {
    const local = normalizeSearchText(`${row[0]} ${row[2]}`);
    const country = countrySearchText(row[1]);
    const code = row[1].toLowerCase();
    if (tokens.every((token) => local.includes(token) || country.includes(token) || code.includes(token))) {
      matches.push(row);
    }
    if (matches.length >= limit) break;
  }
  return matches;
}
