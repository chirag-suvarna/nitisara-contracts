import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const intakeSchema = new URL("../../buildpack/schemas/intake_answers.schema.json", import.meta.url);
const derivedFactsSchema = new URL("../../buildpack/schemas/derived_facts.schema.json", import.meta.url);
const intakeDefinition = new URL("../../buildpack/rulepack/chat/intake.yaml", import.meta.url);
const slaPlaceholders = new URL("../../buildpack/rulepack/sla/placeholders.yaml", import.meta.url);
const extractionPrompt = new URL("../../buildpack/prompts/extract_v2.md", import.meta.url);
const nextQuestionPrompt = new URL("../../buildpack/prompts/next_question_v2.md", import.meta.url);
const chatSpec = new URL("../../buildpack/docs/04-chat-spec.md", import.meta.url);
const extractionCases = new URL("../../buildpack/eval/extraction_cases.jsonl", import.meta.url);
const valuesRules = new URL("../../buildpack/rulepack/values.yaml", import.meta.url);
const architecture = new URL("../../buildpack/docs/02-architecture.md", import.meta.url);
const handoverPrototype = new URL("../../handover/prototype/intake-prototype.html", import.meta.url);
const buildpackPrototype = new URL("../../buildpack/src/prototype_template.html", import.meta.url);
const parityScript = fileURLToPath(new URL("../../handover/tools/js/parity.js", import.meta.url));

test("SLA prototype contract requires service location and a milestone count only for milestone fees", async () => {
  const [schemaText, derivedFactsText, intake, values] = await Promise.all([
    readFile(intakeSchema, "utf8"),
    readFile(derivedFactsSchema, "utf8"),
    readFile(intakeDefinition, "utf8"),
    readFile(valuesRules, "utf8"),
  ]);
  const schema = JSON.parse(schemaText) as {
    required: string[];
    properties: { service_location: { enum: string[] }; milestones_per_year: { minimum: number; maximum: number }; fee_amount: { description: string; multipleOf: number } };
    allOf: Array<{ if: { properties: { fee_unit: { const: string } } }; then: { required: string[] } }>;
  };
  const derivedFacts = JSON.parse(derivedFactsText) as {
    allOf: Array<{ if: { properties: { fee_model: { const: string } } }; then: { required: string[] } }>;
  };

  assert.ok(schema.required.includes("service_location"));
  assert.deepEqual(schema.properties.service_location.enum, [
    "customer_premises",
    "provider_premises",
    "remote",
    "hybrid",
  ]);
  assert.equal(schema.properties.milestones_per_year.minimum, 1);
  assert.equal(schema.properties.milestones_per_year.maximum, 52);
  assert.equal(schema.properties.fee_amount.multipleOf, 0.01);
  assert.match(schema.properties.fee_amount.description, /two fractional decimal places/);
  assert.ok(schema.allOf.some((condition) =>
    condition.if.properties.fee_unit.const === "milestone" &&
    condition.then.required.includes("milestones_per_year")));
  assert.ok(derivedFacts.allOf.some((condition) =>
    condition.if.properties.fee_model.const === "milestones" &&
    condition.then.required.includes("milestones_per_year")));
  assert.match(intake, /id: milestones_per_year, required_when: "a\.fee_unit == 'milestone'"/);
  assert.ok(values.includes("max(billing_frequency == 'quarterly' ? 3 : 1, fee_model == 'milestones' ? 12 / milestones_per_year : 0)"));
});

test("milestone total clarification stays separate from the annual count", async () => {
  const [extract, nextQuestion, spec, architectureText] = await Promise.all([
    readFile(extractionPrompt, "utf8"),
    readFile(nextQuestionPrompt, "utf8"),
    readFile(chatSpec, "utf8"),
    readFile(architecture, "utf8"),
  ]);

  assert.match(extract, /do\s+not ask a question in this extraction call/);
  assert.match(extract, /reruns\s+extraction over the full conversation/);
  assert.match(extract, /Never calculate fee_amount by dividing a project total/);
  assert.match(extract, /exact repeated\s+amount due at each milestone is explicitly stated/);
  assert.doesNotMatch(extract, /total in paise divides evenly/);
  assert.match(extract, /fixed form asks for an explicit per-milestone amount/);
  assert.match(extract, /not an unequal schedule/);
  assert.match(extract, /replaces the prior\s+extracted-slot snapshot/);
  assert.match(extract, /clear any previously extracted fee_amount/);
  assert.match(extract, /through next_question_v2\.md/);
  assert.match(extract, /office visits twice a week and remote work otherwise/);
  assert.match(extract, /ignore them and extract deal facts only/);
  assert.match(nextQuestion, /how many milestones that total\s+covers/);
  assert.match(nextQuestion, /These are separate counts/);
  assert.match(nextQuestion, /exact repeated amount due at each\s+milestone/);
  assert.match(nextQuestion, /expected annual milestone count is unsettled/);
  assert.match(nextQuestion, /Do not infer equal payments from a count alone/);
  assert.match(spec, /prompts\/extract_v2\.md/);
  assert.match(spec, /prompts\/next_question_v2\.md/);
  assert.match(spec, /the fixed form asks for an explicit amount due at each milestone/);
  assert.match(spec, /not a sparse patch merge/);
  assert.match(spec, /clear any previous fee_amount/);
  assert.match(architectureText, /replace extracted-slot snapshot/);
});

test("extraction evaluation covers explicit delivery locations and unsafe milestone schedules", async () => {
  const rows = (await readFile(extractionCases, "utf8")).split(/\r?\n/).filter(Boolean)
    .map((line) => JSON.parse(line) as { id: string; expected: Record<string, unknown>; messages: Array<{ text: string }>; must_not_extract?: string[] });
  const locations = new Set(rows.map((row) => row.expected.service_location).filter((value): value is string => typeof value === "string"));
  assert.equal(rows.length, 37);
  assert.deepEqual([...locations].sort(), ["customer_premises", "hybrid", "provider_premises", "remote"]);
  assert.match(rows.find((row) => row.id === "EX-37")?.messages[0]?.text ?? "", /twice a week and remotely otherwise/);

  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const id of ["EX-07", "EX-14", "EX-18", "EX-34", "EX-35", "EX-36"]) {
    assert.ok(byId.get(id)?.must_not_extract?.includes("milestones_per_year"), `${id} must not treat project count as annual count`);
  }
  for (const id of ["EX-34", "EX-35", "EX-36"]) {
    assert.ok(byId.get(id)?.must_not_extract?.includes("fee_amount"), `${id} must leave an unrepresentable fee unresolved`);
  }
  assert.ok(byId.get("EX-14")?.must_not_extract?.includes("fee_amount"), "EX-14 must not infer the equal split from the project total");
});

test("handover and buildpack prototypes keep the reviewed local-only and answer-mapping behavior", async () => {
  const [handover, buildpack, placeholders] = await Promise.all([
    readFile(handoverPrototype, "utf8"),
    readFile(buildpackPrototype, "utf8"),
    readFile(slaPlaceholders, "utf8"),
  ]);

  assert.doesNotMatch(handover, /window\.claude/);
  assert.match(handover, /function months\(\)\{return numMonths\(S\.v\.term\)\}/);
  assert.match(handover, /function days\(\)\{return numDays\(S\.v\.notice\)\}/);
  assert.match(handover, /function workChanged\(\)\{[\s\S]*delete F\.taps\.P9b;[\s\S]*F\.scope=scopeState\(\)/);
  assert.match(handover, /How many service milestones do you expect in a year\?/);
  assert.match(handover, /a\.milestones_per_year=S\.v\.milestonesPerYear/);
  assert.match(handover, /if\(!Number\.isInteger\(py\)\|\|py<1\|\|py>52\)throw new Error\("milestones_per_year/);
  assert.match(handover, /milestones_per_year:"the number of milestones per year"/);
  assert.doesNotMatch(handover, /default_milestones_per_year|milestones_per_year",4/);

  assert.match(buildpack, /max:52, ask:x=>x\.feeUnit==="milestone"/);
  assert.match(buildpack, /inp\.setAttribute\("aria-label", q\)/);
  assert.match(buildpack, /function feePaise\(value\)/);
  assert.match(buildpack, /a\*count/);
  assert.match(buildpack, /Enter an expected milestone count from 1 to 52 per year/);
  assert.match(buildpack, /At least \$\{F\(p\.uptime\)\}% of service hours each calendar month/);
  assert.match(buildpack, /<td>No commitment<\/td>/);
  assert.match(placeholders, /uptime_commitment: \{from: .*otherwise 'No commitment'/);
  assert.match(buildpack, /customer_premises:"at the Customer's premises"/);
  assert.match(placeholders, /service_location: \{from: .*at the Customer's premises.*at the Service Provider's premises.*remotely.*partly at the Customer's premises/);
});

test("handover parity CLI rejects missing input and mismatched engine output", async () => {
  const missing = spawnSync(process.execPath, [parityScript], { encoding: "utf8", timeout: 5_000 });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /usage: node parity\.js <out_dir>/);

  const directory = await mkdtemp(join(tmpdir(), "contractgenerate-parity-"));
  try {
    await writeFile(join(directory, "engine.js"), 'module.exports={evaluate:()=>({ranked:[{id:"actual",title:"actual"}],free:[]})};');
    await writeFile(join(directory, "parity.json"), JSON.stringify([{
      a: {},
      ranked: ["expected"],
      free: [],
      titles: ["expected"],
      texts: [],
    }]));
    const mismatch = spawnSync(process.execPath, [parityScript, directory], { encoding: "utf8", timeout: 5_000 });
    assert.equal(mismatch.status, 1);
    assert.match(mismatch.stdout, /0 of 1 deals identical/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
