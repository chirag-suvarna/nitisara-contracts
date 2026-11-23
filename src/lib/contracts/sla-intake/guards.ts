/** Deterministic port of handover/tools/guards_detect.py. Call with work text only. */
export type GuardDetection = {
  state: "yes" | "no" | "not_established";
  evidence: string;
  pending_term: boolean;
};

const APPROVED = ["security\\s+guards?", "security\\s+personnel", "guards?"];
const PENDING = ["security\\s+staff", "security\\s+officers?", "security\\s+supervisors?", "watchm[ae]n", "chowkidars?", "bouncers?", "gunm[ae]n", "marshals?"];
const NOT_A_GUARD_AFTER = new Set(["rail", "rails", "room", "house", "band", "dog", "dogs"]);
const NEG_BEFORE = new Set(["no", "not", "without", "excluding", "excludes", "exclude", "except", "minus", "sans", "bina", "nahi", "nahin"]);
const BREAK = new Set(["but", "and", "plus", "with", "also", "aur"]);
const NEG_AFTER = /^\s*(?:(?:is|are|will be)\s+)?(?:not\s+(?:included|required|needed|part|provided|deployed)|excluded|nahi|nahin)\b/i;

type Mention = { start: number; end: number; text: string };

function mentions(input: string, patterns: readonly string[]): Mention[] {
  const result: Mention[] = [];
  for (const pattern of patterns) {
    const expression = new RegExp(`(?<![a-z])${pattern}(?![a-z])`, "gi");
    for (const match of input.matchAll(expression)) {
      const start = match.index;
      const end = start + match[0].length;
      const next = /^\s*([a-z]+)/i.exec(input.slice(end));
      if (next && NOT_A_GUARD_AFTER.has(next[1].toLowerCase())) continue;
      if (result.some((item) => start >= item.start && end <= item.end)) continue;
      result.push({ start, end, text: match[0] });
    }
  }
  return result.sort((a, b) => a.start - b.start || a.end - b.end);
}

function negated(input: string, mention: Mention): boolean {
  if (NEG_AFTER.test(input.slice(mention.end))) return true;
  const clause = input.slice(0, mention.start).split(/[.;,\n]/).at(-1) ?? "";
  let tokens: string[] = clause.toLowerCase().match(/[a-z']+/g) ?? [];
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    if (BREAK.has(tokens[index])) {
      tokens = tokens.slice(index + 1);
      break;
    }
  }
  return tokens.slice(-5).some((token) => NEG_BEFORE.has(token) || ["don't", "dont", "won't", "wont"].includes(token));
}

export function detectGuards(workText: string): GuardDetection {
  const approved = mentions(workText, [...APPROVED].sort((a, b) => b.length - a.length));
  const positive = approved.find((mention) => !negated(workText, mention));
  if (positive) {
    const before = workText.slice(0, Math.max(0, positive.start - 25));
    const start = before.lastIndexOf(" ") + 1;
    return { state: "yes", evidence: workText.slice(start, Math.min(workText.length, positive.end + 15)).trim(), pending_term: false };
  }
  if (approved.length > 0) {
    const first = approved[0];
    return { state: "no", evidence: workText.slice(Math.max(0, first.start - 30), first.end + 20).trim(), pending_term: false };
  }
  const pending = mentions(workText, PENDING).find((mention) => !negated(workText, mention));
  return { state: "not_established", evidence: pending?.text ?? "", pending_term: Boolean(pending) };
}
