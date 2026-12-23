// Spec-catalog evidence lint: every "verified" entry must point at a test
// that actually exists (file present + test title present in source).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const catalogPath = ".coherence/catalog.jsonl";

test("catalog: every verified spec resolves to a real test", async () => {
  const raw = await readFile(catalogPath, "utf8");
  const lines = raw.split("\n").filter((l) => l.trim().length > 0);
  assert.ok(lines.length >= 10, "catalog has entries");
  const ids = new Set<string>();
  let verifiedCount = 0;
  for (const line of lines) {
    const entry = JSON.parse(line) as {
      id: string;
      title: string;
      status: string;
      statement?: string;
      acceptance_criteria?: string[];
      verified_by?: { file: string; test: string }[];
    };
    assert.ok(entry.id && /^SH-\d{3}$/.test(entry.id), "id shape: " + entry.id);
    assert.ok(!ids.has(entry.id), "unique id " + entry.id);
    ids.add(entry.id);
    assert.ok(entry.title && entry.title.length > 3, entry.id + " has a title");
    if (entry.status !== "verified") continue;
    verifiedCount++;
    assert.ok(entry.statement && entry.statement.length > 20, entry.id + " has a statement");
    assert.ok(Array.isArray(entry.acceptance_criteria) && entry.acceptance_criteria.length > 0, entry.id + " has ACs");
    assert.ok(Array.isArray(entry.verified_by) && entry.verified_by.length > 0, entry.id + " has evidence links");
    for (const link of entry.verified_by) {
      let src = "";
      try {
        await access(link.file);
        src = await readFile(link.file, "utf8");
      } catch {
        assert.fail(entry.id + " evidence file missing: " + link.file);
      }
      if (link.file.endsWith(".mjs") || link.file.endsWith(".ts") && link.file.startsWith("tools/")) {
        // build-script links are verified by running the script in CI
        assert.ok(src.length > 0, link.file + " is not empty");
        continue;
      }
      assert.ok(
        src.includes('test("' + link.test + '"') || src.includes("test('" + link.test + "'"),
        entry.id + " evidence test not found in " + link.file + ": " + link.test
      );
    }
  }
  assert.ok(verifiedCount >= 15, "at least 15 verified specs (got " + verifiedCount + ")");
});