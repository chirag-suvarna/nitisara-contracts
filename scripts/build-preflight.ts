import { loadEnvConfig } from "@next/env";

import { productionReadiness } from "../src/lib/config/production-readiness";
import { missingEnvironmentExampleNames } from "./env-contract";

loadEnvConfig(process.cwd());
const readiness = productionReadiness(process.env);
const productionBuild = process.env.VERCEL_ENV === "production";
const envExampleMissing = missingEnvironmentExampleNames(process.cwd());

if (readiness.ready && envExampleMissing.length === 0) {
  console.log("Production configuration preflight passed (presence and format only).");
} else {
  const missing = readiness.groups.filter((group) => group.missing.length > 0);
  for (const group of missing) console.log(`${group.service}: missing ${group.missing.join(", ")}`);
  for (const item of readiness.invalid) console.log(`Invalid configuration: ${item}`);
  if (envExampleMissing.length > 0) console.log(`.env.example missing environment names: ${envExampleMissing.join(", ")}`);
  if (productionBuild) {
    console.error("Production build blocked by incomplete configuration. No provider values were printed.");
    process.exitCode = 1;
  } else {
    console.log("Local/preview build continues; strict configuration enforcement runs only for VERCEL_ENV=production.");
  }
}
