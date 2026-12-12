import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parse as parseYamlContent } from "yaml";

import { isSlaRulePack, type SlaRulePack } from "../src/lib/contracts/sla-intake/engine";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACK_ROOT = path.join(ROOT, "buildpack", "rulepack");
const OUTPUT_PATH = path.join(ROOT, "src", "lib", "contracts", "sla-intake", "pack-data.json");
const SUPPORTED_ENGINE_MAJOR = 2;

type PlainRecord = Record<string, unknown>;
type PackCompilerInput = {
  manifest: unknown;
  values: unknown;
  risks: readonly unknown[];
  conduct: unknown;
};

function record(value: unknown): PlainRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  return value as PlainRecord;
}

function requiredRecord(value: unknown, label: string): PlainRecord {
  const result = record(value);
  if (!result) throw new Error(`rulepack_${label}_invalid`);
  return result;
}

export function supportedPackVersion(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^(\d+)\.(\d+)\.(\d+)$/u.test(value)) {
    throw new Error(`rulepack_${label}_version_invalid`);
  }
  const major = Number(value.split(".", 1)[0]);
  if (major !== SUPPORTED_ENGINE_MAJOR) throw new Error("rulepack_engine_version_unsupported");
  return value;
}

export function assertPackVersionAgreement(manifestVersion: unknown, valuesVersion: unknown): string {
  const manifest = supportedPackVersion(manifestVersion, "manifest");
  const values = supportedPackVersion(valuesVersion, "values");
  if (manifest !== values) throw new Error("rulepack_manifest_values_version_mismatch");
  return manifest;
}

export function compilePackData(input: PackCompilerInput): SlaRulePack {
  const manifest = requiredRecord(input.manifest, "manifest");
  const values = requiredRecord(input.values, "values");
  const manifestVersion = assertPackVersionAgreement(manifest.pack_version, values.pack_version);

  if (!Array.isArray(input.risks) || input.risks.length < 1 || input.risks.length > 200) {
    throw new Error("rulepack_risks_invalid");
  }
  const risks = input.risks.map((rawRisk) => {
    const risk = requiredRecord(rawRisk, "risk");
    if (risk.pack_version !== manifestVersion || typeof risk.id !== "string" || !Array.isArray(risk.variants)) {
      throw new Error("rulepack_risk_version_or_shape_invalid");
    }
    return {
      id: risk.id,
      trigger: risk.trigger,
      variants: risk.variants.map((rawVariant) => {
        const variant = requiredRecord(rawVariant, "variant");
        return {
          role: variant.role,
          group: variant.group,
          severity: variant.severity,
          tier: variant.tier ?? null,
          ranking_value: variant.ranking_value ?? null,
          title: variant.title,
          wording: variant.wording,
          addenda: Array.isArray(variant.addenda) ? variant.addenda : [],
          conduct_slot: variant.conduct_slot ?? null,
        };
      }),
    };
  }).sort((left, right) => String(left.id).localeCompare(String(right.id)));

  const constants = requiredRecord(values.constants, "constants");
  const conductRoot = requiredRecord(input.conduct, "conduct");
  if (!Array.isArray(conductRoot.slots) || conductRoot.slots.length > 100) {
    throw new Error("rulepack_conduct_slots_invalid");
  }
  const conductSlots: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const rawSlot of conductRoot.slots) {
    const slot = requiredRecord(rawSlot, "conduct_slot");
    if (typeof slot.id !== "string" || !/^[a-z][a-z0-9_]{0,79}$/u.test(slot.id)
      || Object.hasOwn(conductSlots, slot.id) || !Array.isArray(slot.options)) {
      throw new Error("rulepack_conduct_slot_shape_invalid");
    }
    conductSlots[slot.id] = {
      options: slot.options.map((rawOption) => {
        const option = requiredRecord(rawOption, "conduct_option");
        return { value: option.value, state: option.state };
      }),
      confirmed_clause: slot.confirmed_clause,
      contradicted_clause: slot.contradicted_clause,
    };
  }

  const compiled: unknown = {
    pack_version: manifestVersion,
    risks,
    conduct_slots: conductSlots,
    constants: {
      rbi_bank_rate_percent: constants.rbi_bank_rate_percent as number,
      msme_rate_percent: constants.msme_rate_percent as number,
      gst_rate_percent: constants.gst_rate_percent as number,
    },
  };
  if (!isSlaRulePack(compiled)) throw new Error("rulepack_compiled_runtime_schema_invalid");
  return compiled;
}

export function verifyPackChecksums(manifest: unknown, sourceFiles: ReadonlyMap<string, Uint8Array | string>): void {
  const root = requiredRecord(manifest, "manifest");
  const checksums = requiredRecord(root.sha256, "checksums");
  const entries = Object.entries(checksums);
  if (entries.length < 1 || entries.length > 200) throw new Error("rulepack_checksums_invalid");

  for (const [relative, expected] of entries) {
    if (!/^[A-Za-z0-9_./-]{1,200}$/u.test(relative) || relative.startsWith("/")
      || relative.split("/").includes("..") || typeof expected !== "string" || !/^[a-f0-9]{64}$/u.test(expected)) {
      throw new Error("rulepack_checksum_entry_invalid");
    }
    const bytes = sourceFiles.get(relative);
    if (bytes === undefined) throw new Error("rulepack_checksum_source_missing");
    const actual = createHash("sha256").update(bytes).digest("hex");
    if (actual !== expected) throw new Error("rulepack_source_checksum_mismatch");
  }
}

function parseYaml(source: string, label: string): unknown {
  try {
    return parseYamlDocument(source);
  } catch {
    throw new Error(`rulepack_${label}_yaml_invalid`);
  }
}

function parseYamlDocument(source: string): unknown {
  return parseYamlContent(source, { uniqueKeys: true });
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const item = record(value);
  if (!item) return JSON.stringify(value);
  return `{${Object.keys(item).sort().map((key) => `${JSON.stringify(key)}:${stableJson(item[key])}`).join(",")}}`;
}

export function assertCompiledPackMatches(actual: unknown, expected: SlaRulePack): void {
  const current = record(actual);
  if (!current || current.pack_version !== expected.pack_version) {
    throw new Error("compiled_rulepack_version_stale");
  }
  if (!isSlaRulePack(actual) || stableJson(actual) !== stableJson(expected)) {
    throw new Error("compiled_rulepack_content_stale");
  }
}

export async function loadAuthoritativePack(root = ROOT): Promise<SlaRulePack> {
  const packRoot = path.join(root, "buildpack", "rulepack");
  const manifestText = await readFile(path.join(packRoot, "manifest.yaml"), "utf8");
  const manifest = parseYaml(manifestText, "manifest");
  const manifestObject = requiredRecord(manifest, "manifest");
  const checksumMap = requiredRecord(manifestObject.sha256, "checksums");
  const sourceBytes = new Map<string, Buffer>();

  for (const relative of Object.keys(checksumMap)) {
    const resolved = path.resolve(packRoot, relative);
    if (!resolved.startsWith(`${packRoot}${path.sep}`)) throw new Error("rulepack_source_path_invalid");
    try {
      sourceBytes.set(relative, await readFile(resolved));
    } catch {
      throw new Error("rulepack_checksum_source_missing");
    }
  }
  verifyPackChecksums(manifest, sourceBytes);

  const riskPaths = Object.keys(checksumMap)
    .filter((name) => /^risks\/RL2-[0-9]{2}\.yaml$/u.test(name))
    .sort();
  const diskRiskNames = (await readdir(path.join(packRoot, "risks")))
    .filter((name) => /^RL2-[0-9]{2}\.yaml$/u.test(name))
    .sort()
    .map((name) => `risks/${name}`);
  if (riskPaths.length !== diskRiskNames.length || riskPaths.some((name, index) => name !== diskRiskNames[index])) {
    throw new Error("rulepack_manifest_risk_inventory_mismatch");
  }

  const values = parseYaml(sourceBytes.get("values.yaml")?.toString("utf8") ?? "", "values");
  const conduct = parseYaml(sourceBytes.get("chat/conduct_slots.yaml")?.toString("utf8") ?? "", "conduct_slots");
  if (!sourceBytes.has("values.yaml") || !sourceBytes.has("chat/conduct_slots.yaml")) {
    throw new Error("rulepack_required_source_missing");
  }
  const risks = riskPaths.map((name) => parseYaml(sourceBytes.get(name)?.toString("utf8") ?? "", "risk"));
  return compilePackData({ manifest, values, risks, conduct });
}

function serializePack(pack: SlaRulePack): string {
  return `${JSON.stringify(pack)}\n`;
}

async function main(): Promise<void> {
  const mode = process.argv[2];
  if (mode !== "--check" && mode !== "--write") {
    console.error("Usage: pnpm pack:check | pnpm pack:compile");
    process.exitCode = 2;
    return;
  }

  try {
    const compiled = await loadAuthoritativePack();
    if (mode === "--write") {
      await writeFile(OUTPUT_PATH, serializePack(compiled), { mode: 0o644 });
      console.log(`PASS compiled ${compiled.pack_version} runtime pack data from verified manifest sources; compilation does not sign or approve the pack.`);
      return;
    }

    const current = JSON.parse(await readFile(OUTPUT_PATH, "utf8")) as unknown;
    assertCompiledPackMatches(current, compiled);
    console.log(`PASS compiled runtime pack matches manifest version ${compiled.pack_version} and its source checksums; this does not approve the pack.`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "rulepack_check_failed";
    console.error(`FAIL pack compilation check (${reason}). No signature or legal approval is inferred.`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === path.resolve(fileURLToPath(import.meta.url))) void main();
