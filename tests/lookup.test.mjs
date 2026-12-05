import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCode,
  findMatches,
  getCodeHints,
  decodeModel,
  buildSearchLinks,
  readHistory,
  saveHistory,
  clearHistory,
  vintageStatus,
} from "../js/lookup.mjs";

const white = {
  id: "white",
  code: "FW-T51-058",
  productCode: "FW-T51-058-1",
  variantCodes: ["FW-T51-058-1-02", "FW-T51-058-1-03"],
};
const black = {
  id: "black",
  code: "FW-T51-058",
  productCode: "FW-T51-058-2",
  variantCodes: ["FW-T51-058-2-02"],
};
const otherStyle = {
  id: "other",
  code: "FW-T52-058",
  productCode: "FW-T52-058-1",
  variantCodes: ["FW-T52-058-1-02"],
};
const records = [black, otherStyle, white];

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("canonical, compact, Unicode, and spaced codes identify the same base", () => {
  for (const input of ["fw-t51-058", " FWT51058 ", "fw–t51–058", "ＦＷ－Ｔ５１－０５８", "FW T51 058", "FW - T51 - 058"]) {
    const parsed = normalizeCode(input);
    assert.equal(parsed.valid, true, input);
    assert.equal(parsed.normalized, "FW-T51-058", input);
    assert.equal(parsed.baseCode, "FW-T51-058", input);
    assert.equal(parsed.prefix, "FWT", input);
    assert.deepEqual(parsed.suffix, []);
  }
});

test("variant suffixes keep their exact boundaries and leading zeroes", () => {
  for (const input of ["fw-t51-058-1-02", "FWT51058-1-02", "FW T51 058 1 02"]) {
    const parsed = normalizeCode(input);
    assert.equal(parsed.normalized, "FW-T51-058-1-02");
    assert.deepEqual(parsed.suffix, ["1", "02"]);
  }
  assert.equal(normalizeCode("FWT51058102").valid, false, "ambiguous joined suffixes must not be guessed");
});

test("prefixes are hints and never garment matches", () => {
  for (const input of ["HCC", "HC-C", "hc c"]) {
    const parsed = normalizeCode(input);
    assert.equal(parsed.kind, "prefix");
    assert.equal(parsed.normalized, "HCC");
    assert.equal(parsed.baseCode, null);
    assert.deepEqual(findMatches(records, parsed), { type: "prefix", matches: [] });
    assert.deepEqual(buildSearchLinks(parsed), []);
  }
});

test("malformed input cannot silently turn into a plausible garment code", () => {
  for (const input of [null, 123, {}, "", "garment", "HC-C2", "HC-C23-100<script>", "HC-C23-100?size=2", "-HCC", "HC--C", "FW-T51-058--1", "FW-T51-058-", "A".repeat(97)]) {
    const parsed = normalizeCode(input);
    assert.equal(parsed.valid, false, String(input));
    assert.equal(typeof parsed.error, "string");
    assert.deepEqual(findMatches(records, parsed), { type: "none", matches: [] });
  }
});

test("a structurally valid unknown brand can still match a catalog record", () => {
  const parsed = normalizeCode("ZZ-P01-999");
  assert.equal(parsed.valid, true);
  assert.equal(findMatches([{ code: "ZZ-P01-999" }], parsed).type, "style");
  assert.deepEqual(getCodeHints(parsed), { brand: null, itemType: "Pants / Trousers", seasonCode: "Z" });
});

test("a base-code query retains all records and never claims a specific variant", () => {
  const result = findMatches(records, normalizeCode("FW-T51-058"));
  assert.equal(result.type, "style");
  assert.deepEqual(result.matches.map(({ record }) => record.id), ["black", "white"]);
  assert.ok(result.matches.every(({ matchType }) => matchType === "style"));
});

test("full source-listed variant codes rank first without hiding other records", () => {
  const result = findMatches(records, normalizeCode("FW-T51-058-1-02"));
  assert.equal(result.type, "exact");
  assert.deepEqual(result.matches.map(({ record, matchType }) => [record.id, matchType]), [
    ["white", "exact"],
    ["black", "variant-unconfirmed"],
  ]);
  assert.equal(records[0], black, "matching must not reorder the original catalog");
});

test("source-listed product/color code can match exactly", () => {
  const result = findMatches(records, normalizeCode("FW-T51-058-1"));
  assert.equal(result.type, "exact");
  assert.equal(result.matches[0].record, white);
});

test("an unlisted suffix cannot borrow an exact match from another color or size", () => {
  for (const query of ["FW-T51-058-9-99", "FW-T51-058-1-2", "FW-T51-058-1-04"]) {
    const result = findMatches(records, normalizeCode(query));
    assert.equal(result.type, "variant-unconfirmed", query);
    assert.equal(result.matches.length, 2);
    assert.ok(result.matches.every(({ matchType }) => matchType === "variant-unconfirmed"));
  }
});

test("the complete model and material digits participate in garment matching", () => {
  const coats = [{ code: "HC-C23-100" }, { code: "HC-C99-100" }, { code: "HC-C23-001" }];
  const result = findMatches(coats, normalizeCode("HC-C23-100"));
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].record.code, "HC-C23-100");
  assert.deepEqual(findMatches(coats, normalizeCode("HC-C23-999")), { type: "none", matches: [] });
});

test("repeated source records remain available and malformed records are ignored", () => {
  const duplicate = { ...white, id: "another-source" };
  const result = findMatches([null, {}, { code: "HCC" }, white, duplicate], normalizeCode("FW-T51-058-1-02"));
  assert.equal(result.matches.length, 2);
  assert.ok(result.matches.every(({ matchType }) => matchType === "exact"));
  assert.deepEqual(findMatches(null, normalizeCode("FW-T51-058")), { type: "none", matches: [] });
});

test("code hints expose letters but never infer a year", () => {
  assert.deepEqual(getCodeHints(normalizeCode("HC-C23-100")), {
    brand: "Yohji Yamamoto POUR HOMME",
    itemType: "Coat",
    seasonCode: "C",
  });
  assert.equal(getCodeHints(normalizeCode("LC-C23-100")).brand, "LIMI feu");
  assert.deepEqual(getCodeHints(normalizeCode("not a code")), { brand: null, itemType: null, seasonCode: null });
});

test("external links quote the complete code and explicitly separate base broadening", () => {
  const links = buildSearchLinks(normalizeCode("FW-T51-058-1-02"));
  assert.equal(links.length, 6);
  for (const link of links.slice(0, 5)) {
    const url = new URL(link.url);
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, "www.google.com");
    assert.ok(url.searchParams.get("q").includes('"FW-T51-058-1-02"'));
    assert.ok(link.label && link.description);
  }
  assert.equal(new URL(links[1].url).searchParams.get("tbm"), "isch");
  assert.match(links[5].label, /Broaden/);
  assert.ok(new URL(links[5].url).searchParams.get("q").includes('"FW-T51-058"'));
  assert.equal(buildSearchLinks(normalizeCode("FW-T51-058")).length, 5);
});

test("legacy history migrates only valid codes, dropping HTML and inferred metadata", () => {
  const storage = memoryStorage({
    yohjiHistory: JSON.stringify([
      { serial: "fw-t51-058", season: "invented season", item: "invented item" },
      { serial: "FW-T51-058" },
      { serial: '<img src=x onerror="alert(1)">' },
      null,
      { serial: "HC-C23-100" },
    ]),
  });
  assert.deepEqual(readHistory(storage), ["FW-T51-058", "HC-C23-100"]);
  assert.equal(storage.getItem("yohjiHistory"), null);
  assert.ok([...storage.values.values()].every((value) => !value.includes("invented")));
  assert.deepEqual(readHistory(storage), ["FW-T51-058", "HC-C23-100"]);
});

test("history deduplicates normalized queries, keeps newest first, and caps length", () => {
  const storage = memoryStorage();
  for (let i = 0; i < 12; i += 1) saveHistory(storage, `HC-C${String(i).padStart(2, "0")}-100`);
  assert.equal(readHistory(storage).length, 10);
  const updated = saveHistory(storage, "hcc05100");
  assert.equal(updated[0], "HC-C05-100");
  assert.equal(updated.filter((code) => code === "HC-C05-100").length, 1);
  assert.deepEqual(readHistory(storage), updated);
  assert.deepEqual(saveHistory(storage, "<script>"), updated);
});

test("corrupt and blocked storage cannot break the lookup", () => {
  assert.deepEqual(readHistory(memoryStorage({ yohjiHistory: "{broken" })), []);
  const blocked = {
    getItem() { throw new Error("Storage disabled"); },
    setItem() { throw new Error("Quota exceeded"); },
    removeItem() { throw new Error("Storage disabled"); },
  };
  assert.deepEqual(readHistory(blocked), []);
  assert.deepEqual(saveHistory(blocked, "FW-T51-058"), ["FW-T51-058"]);
  assert.deepEqual(clearHistory(blocked), []);
  assert.deepEqual(readHistory(null), []);
});

test("modified current history is revalidated before it reaches the UI", () => {
  const storage = memoryStorage();
  saveHistory(storage, "FW-T51-058");
  const currentKey = [...storage.values.keys()][0];
  storage.setItem(currentKey, JSON.stringify(["<img src=x onerror=alert(1)>", "hc-c23-100", {}, "HC-C23-100"]));
  assert.deepEqual(readHistory(storage), ["HC-C23-100"]);
  storage.setItem(currentKey, "{broken");
  assert.deepEqual(readHistory(storage), []);
});

test("cleared history does not resurrect legacy entries", () => {
  const storage = memoryStorage({ yohjiHistory: JSON.stringify([{ serial: "HC-C23-100" }]) });
  clearHistory(storage);
  assert.deepEqual(readHistory(storage), []);
  storage.setItem("yohjiHistory", JSON.stringify([{ serial: "HC-C23-100" }]));
  assert.deepEqual(readHistory(storage), [], "an empty current history takes precedence over a leftover legacy key");
});


test("historical sources match exact labels without conflating related model codes", async () => {
  const { archiveRecords, findArchiveLeads } = await import("../js/archive.mjs");
  assert.equal(archiveRecords.filter((r) => r.sourceType === "runway").length, 73);
  const vintage = findMatches(archiveRecords, normalizeCode("FJ-J34-109"));
  assert.equal(vintage.type, "style");
  assert.equal(vintage.matches[0].record.sourceType, "resale");
  const official = findMatches(archiveRecords, normalizeCode("FD-J05-200-1"));
  assert.equal(official.type, "exact");
  assert.match(official.matches[0].record.sourceName, /Look 11/);
  const missing = normalizeCode("fd j05 102");
  assert.equal(findMatches(archiveRecords, missing).type, "none");
  assert.deepEqual(findArchiveLeads(missing).map(r => r.productCode), ["FD-J05-200-1"]);
  assert.deepEqual(findArchiveLeads(normalizeCode("FD-J05-200-99")), []);
});


test("vintage status uses sourced collection years, never observation dates", () => {
  assert.equal(vintageStatus({ collectionYear: 2004, sourceType: "runway" }, 2026).label, "Vintage");
  assert.equal(vintageStatus({ collectionYear: 2004, sourceType: "resale" }, 2026).label, "Likely vintage");
  assert.equal(vintageStatus({ collectionYear: 2006, sourceType: "runway" }, 2026).label, "At the 20-year cutoff");
  assert.equal(vintageStatus({ collectionYear: 2021, sourceType: "runway" }, 2026).label, "Not vintage");
  assert.equal(vintageStatus({ collectionYear: 0, sourceType: "resale" }, 2026).label, "Age unverified");
  assert.equal(vintageStatus({ lastSeenAt: "2000-01-01" }, 2026).label, "Age unverified");
  assert.equal(vintageStatus({ collectionYear: 2004 }, 2026).label, "Age unverified");
  assert.equal(vintageStatus({ sourceType: "runway", collectionYear: 2027 }, 2026).label, "Age unverified");
});

test("an unlisted label decodes a scoped model without a catalog", () => {
  const parsed = normalizeCode("ｆｄ－ｊ０５－１０２－１－０２");
  assert.deepEqual(decodeModel(parsed), {
    brand: "Yohji Yamamoto Femme", itemType: "Jacket", seasonCode: "D",
    modelNumber: "05", modelCode: "J05", modelKey: "FD-J05", materialCode: "102",
  });
  assert.equal(findMatches([], parsed).type, "none");
  const reference = decodeModel(normalizeCode("FD-J05-200-1"));
  assert.equal(reference.modelKey, decodeModel(parsed).modelKey);
  assert.notEqual(reference.materialCode, decodeModel(parsed).materialCode);
  assert.equal(findMatches([{ code: "FD-J05-200" }], parsed).type, "none");
});

test("model numbers do not cross prefix or garment-type boundaries", () => {
  const keys = ["FD-J05-102", "HC-J05-102", "FD-D05-102"].map(s => decodeModel(normalizeCode(s)).modelKey);
  assert.equal(new Set(keys).size, 3);
  assert.equal(decodeModel(normalizeCode("FDJ")), null);
  const unknown = decodeModel(normalizeCode("ZZ-Q07-999"));
  assert.equal(unknown.modelKey, "ZZ-Q07");
  assert.equal(unknown.brand, null);
  assert.equal(unknown.itemType, null);
});

test("model-only and full serials produce the same scoped model without a catalog", () => {
  for (const input of ["FD-J05", "fdj05", "ＦＤ−Ｊ０５", "FD J05"]) {
    const parsed = normalizeCode(input);
    assert.equal(parsed.kind, "model");
    assert.equal(parsed.normalized, "FD-J05");
    assert.equal(decodeModel(parsed).modelKey, "FD-J05");
    assert.equal(decodeModel(parsed).materialCode, null);
    assert.deepEqual(findMatches([{ code: "FD-J05-102" }], parsed).matches, []);
  }
  assert.equal(decodeModel(normalizeCode("FDJ05102")).modelKey, "FD-J05");
  assert.equal(decodeModel(normalizeCode("FD-J05-102-1-02")).modelKey, "FD-J05");
  assert.equal(decodeModel(normalizeCode("GK-J05-102")).modelKey, "GK-J05");
  assert.equal(normalizeCode("FD-J05-10").valid, false);
});

test('scanner reads printed serials and never turns loose numbers into a model', async () => {
  const { readLabelCodes } = await import('../js/scan.mjs');
  assert.deepEqual(readLabelCodes('YOHJI YAMAMOTO\nＦＤ−Ｊ０５−１０２\nSIZE 2\n100% WOOL'), ['FD-J05-102']);
  assert.deepEqual(readLabelCodes('品番: FD J05 102\nFD-J05-\n  102'), ['FD-J05-102']);
  assert.deepEqual(readLabelCodes('FD-J05-102-1-02\nFD-J05'), ['FD-J05-102-1-02']);
  assert.deepEqual(readLabelCodes('FD-J05\nFDJ05'), ['FD-J05']);
  assert.deepEqual(readLabelCodes('FD-J05-102\nGK-J05-102'), ['FD-J05-102', 'GK-J05-102']);
  for (const invalid of ['100% WOOL\n102\n05', 'FD-J05-10', 'FD-JO5-102', 'FD-J05-102-']) {
    assert.deepEqual(readLabelCodes(invalid), []);
  }
});

test('season candidates follow the chart, retaining repeated dates and shared letters', async () => {
  const { getSeasonCandidates } = await import('../js/lookup.mjs');
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const cells = [...html.match(/<table id="season-reference"[\s\S]+?<\/table>/)[0].matchAll(/<td>([^<]+)<\/td>/g)].map(m => m[1]);
  assert.deepEqual(getSeasonCandidates(cells, getCodeHints(normalizeCode('YT-B15-208')).seasonCode), ['2007 S/S', '2000 A/W', '1994 S/S']);
  assert.ok(getSeasonCandidates(cells, 'E').includes('2022 A/W'));
  assert.deepEqual(getSeasonCandidates(cells, 'A'), []);
  assert.deepEqual(getSeasonCandidates(cells, null), []);
});

test('care tag clues narrow chart dates without assigning one', async () => {
  const { compareCareTagSeasons: compare, getSeasonCandidates } = await import('../js/lookup.mjs');
  const t = ['2007 S/S', '2000 A/W', '1994 S/S'];
  assert.deepEqual(compare(t, { size: 'number', symbols: 'legacy' }), ['2007 S/S', '2000 A/W']);
  assert.deepEqual(compare(t, { size: 'letter' }), ['1994 S/S']);
  const crossover = ['2000 A/W', '2000 S/S', '1999 A/W', '1999 S/S'];
  assert.deepEqual(compare(crossover, { size: 'letter' }), ['1999 S/S']);
  assert.deepEqual(compare(crossover, { size: 'number' }), ['2000 A/W']);
  assert.deepEqual(compare(crossover), crossover);
  assert.deepEqual(compare(t, { symbols: 'modern' }), []);
  assert.deepEqual(compare(['2016 A/W'], { symbols: 'modern' }), ['2016 A/W']);
  assert.deepEqual(compare(['2016 A/W'], { symbols: 'legacy' }), ['2016 A/W']);
  assert.deepEqual(getSeasonCandidates(['L – 2025 A/W'], 'L'), ['2025 A/W']);
});
