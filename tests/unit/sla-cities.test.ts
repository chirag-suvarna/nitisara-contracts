import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { cityAnswer, countryFlag, countryName, readCityIndex, searchCityIndex } from "../../src/lib/contracts/sla-intake/cities";

test("world city options retain country context, flags, and accent-insensitive search", () => {
  const cities = readCityIndex([
    ["Pune", "IN", "Maharashtra"],
    ["Pune", "US", "Illinois"],
    ["Zürich", "CH", "Zurich"],
  ]);
  assert.ok(cities);
  assert.equal(countryName("IN"), "India");
  assert.equal(countryFlag("IN"), "🇮🇳");
  assert.equal(cityAnswer(cities[0]!), "Pune, Maharashtra, India");
  assert.deepEqual(searchCityIndex(cities, "pune maharashtra").map((city) => city[1]), ["IN"]);
  assert.deepEqual(searchCityIndex(cities, "zurich switzerland").map((city) => city[0]), ["Zürich"]);
});

test("city index validation rejects malformed rows and unsafe index sizes", () => {
  assert.equal(readCityIndex(null), null);
  assert.equal(readCityIndex([["Pune", "IN", "Maharashtra", 7_000_000]]), null);
  assert.equal(readCityIndex([["Pune", "in", "Maharashtra"]]), null);
  assert.equal(readCityIndex([["Pune", "IN", 7_000_000]]), null);
  assert.equal(readCityIndex(new Array(300_001)), null);
});

test("city index validation reuses decoded rows instead of cloning the large index", () => {
  const decoded: unknown = [["Pune", "IN", "Maharashtra"]];
  assert.equal(readCityIndex(decoded), decoded);
});

test("the shipped city index supports worldwide city search with country context", () => {
  const dataPath = path.join(process.cwd(), "public", "data", "geonames-cities500.json");
  const cities = readCityIndex(JSON.parse(readFileSync(dataPath, "utf8")) as unknown);
  assert.ok(cities);
  assert.ok(cities.length > 200_000);
  assert.ok(new Set(cities.map((city) => city[1])).size > 200);
  assert.ok(searchCityIndex(cities, "Pune Maharashtra India").some((city) => city[0] === "Pune" && city[1] === "IN"));
});
