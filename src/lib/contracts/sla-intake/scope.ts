/** Deterministic port of handover/tools/scope_check.py. The model does not set this state. */
export type ScopeLine = { src: string; people_count?: number };
export type ScopeAssessment = { state: "specific" | "vague"; reasons: string[] };

export function replaceSlaClarification(description: string, previousAnswer: string, nextAnswer: string): string {
  const previous = previousAnswer.trim();
  const previousSuffix = previous ? `, ${previous}` : "";
  const base = previousSuffix && description.endsWith(previousSuffix)
    ? description.slice(0, -previousSuffix.length)
    : description;
  const next = nextAnswer.trim();
  if (!next) return base;
  return base ? `${base}, ${next}` : next;
}

const GENERIC = new Set(`service services work works job jobs task tasks support solutions solution marketing digital management maintenance consulting
consultancy consultation development help assistance activities activity operations requirement requirements needs need general various related
business professional end complete full all any etc other others misc miscellaneous things stuff whatever required needed basis regular ongoing
day provide providing provided give giving do doing handle handling manage managing look looking after take care deliver delivering their our
software cloud subscription system systems platform project your the for and with per as of to in on at a an we will they them us it is are be this that from by or kaam sab`.split(/\s+/));
const NUMBER_WORDS = new Set("one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred dozen ek do teen char paanch das".split(" "));
const FREQUENCY = /\b(daily|weekly|monthly|quarterly|yearly|annually|fortnightly|every|each|per\s+(?:day|week|month|quarter|year|shift)|a\s+(?:day|week|month|year)|twice|thrice|once|24\s*[x/]\s*7|round the clock|shifts?|hours?|hrs|roz|har\s+\w+)\b/i;

export function scopeLineFlags(line: ScopeLine): { concrete: boolean; measurable: boolean } {
  const src = line.src;
  const tokens = src.toLowerCase().match(/[a-zA-Z][a-zA-Z0-9+#.-]*/g) ?? [];
  return {
    concrete: tokens.some((token) => token.length > 2 && !GENERIC.has(token)),
    measurable: /\d/.test(src) || tokens.some((token) => NUMBER_WORDS.has(token))
      || FREQUENCY.test(src) || Boolean(line.people_count),
  };
}

export function classifyScope(
  deliverables: readonly ScopeLine[],
  feeUnit = "month",
  category: string | null = null,
): ScopeAssessment {
  if (deliverables.length === 0) return { state: "vague", reasons: ["no deliverable identified"] };
  const reasons: string[] = [];
  const flags = deliverables.map(scopeLineFlags);
  for (let index = 0; index < deliverables.length; index += 1) {
    if (!flags[index].concrete) reasons.push(`no concrete deliverable in "${deliverables[index].src}"`);
  }
  const oneOff = feeUnit === "milestone" || category === "saas";
  if (!oneOff && flags.filter((flag) => flag.measurable).length * 2 < flags.length) {
    reasons.push("fewer than half the lines say how many or how often");
  }
  return { state: reasons.length ? "vague" : "specific", reasons };
}

/** User-word fallback when a model reply fails verification twice. */
export function splitPlainScope(text: string): ScopeLine[] {
  const lines: ScopeLine[] = [];
  for (const part of text.split(/,|;|\band\b|\bplus\b|\n/)) {
    const src = part.trim();
    if (!src) continue;
    const flags = scopeLineFlags({ src });
    if (lines.length > 0 && !flags.concrete && flags.measurable) {
      lines[lines.length - 1].src += `, ${src}`;
    } else {
      lines.push({ src });
    }
  }
  return lines;
}
