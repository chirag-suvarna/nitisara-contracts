import { COUNTRIES } from "./countries";

export type Country = (typeof COUNTRIES)[number];

export function searchCountries(query: string, countries: readonly Country[] = COUNTRIES): Country[] {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return countries.slice();
  const digits = q.replaceAll("+", "");
  return countries.filter((country) => {
    if (country.name.toLowerCase().includes(q)) return true;
    return country.code.replaceAll("+", "").includes(digits);
  });
}

export function defaultCountry(countries: readonly Country[] = COUNTRIES): Country {
  return countries[0] ?? COUNTRIES[0];
}

export function phoneError(country: Country, rawDigits: string): string | null {
  let digits = "";
  for (const ch of String(rawDigits || "")) {
    if (ch >= "0" && ch <= "9") digits += ch;
  }
  if (digits.length >= country.min && digits.length <= country.max) return null;
  if (country.min === country.max) {
    return `Enter a valid ${country.min}-digit mobile number for ${country.name}.`;
  }
  return `Enter a valid mobile number for ${country.name} (${country.min}–${country.max} digits).`;
}
