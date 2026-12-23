import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

const entry = fileURLToPath(new URL("openAIContinuity.worker.ts", import.meta.url));
const baseline = process.env.RADAR_TEST_BASELINE_WORKER;
const bundle = await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "browser", write: false,
  plugins: baseline ? [{ name: "test-baseline", setup(builder) {
    builder.onResolve({ filter: /\.\.\/\.\.\/src\/worker\.js$/ }, () => ({ path: baseline }));
  } }] : [],
});

const statements = [];
for (const name of ["0001_initial", "0002_controlled_execution_lock", "0003_gemini_usage_model", "0005_gemini_ambiguity_accounting",
  "0006_gemini_timeout_admission", "0008_monitoring_cycle_observability", "0009_openai_fallback_usage", "0010_email_delivery_ledger"]) {
  const sql = await readFile(new URL(`../../migrations/${name}.sql`, import.meta.url), "utf8");
  statements.push(...sql.trim().split(/\n\s*\n/));
}
const cases = {
  normal: { brave: 10, rss: 4, gemini: 1, luna: 0, email: 1 },
  "historical-max": { brave: 10, rss: 4, gemini: 0, luna: 1, email: 1 },
  "503": { brave: 10, rss: 4, gemini: 3, luna: 1, email: 1 },
  denied: { brave: 10, rss: 4, gemini: 0, luna: 0, email: 1 },
  recovery: { brave: 0, rss: 0, gemini: 0, luna: 0, email: 1 },
};
if (baseline) cases["historical-max"] = cases.denied;

for (const mode of [...Object.keys(cases), ...(baseline ? [] : ["race"])]) {
  const worker = new Miniflare({ workers: [{ config: {
    type: "worker", name: "synthetic-owned-continuity", compatibilityDate: "2026-09-20",
    manifest: { mainModule: "fixture.js", modules: { "fixture.js": { type: "esm", contents: bundle.outputFiles[0].text } } },
    env: { DB: { type: "d1" } },
  } }] });
  try {
    const db = await worker.getD1Database("DB");
    await db.batch(statements.map(sql => db.prepare(sql)));
    const response = await worker.dispatchFetch(`https://fixture.example.test/${mode}`);
    const raw = await response.text();
    assert.equal(response.status, 200, raw);
    const result = JSON.parse(raw);
    if (mode === "race") {
      assert.equal(result.filter(Boolean).length, 1);
      console.log("Native Workerd admission and legacy Gateway contention produced one winner.");
    } else {
      assert.deepEqual(result.counts, cases[mode], raw);
      assert.equal(result.delivery, "accepted", raw);
      assert.ok(result.calls > 0 && result.rowsRead > 0 && result.rowsWritten > 0, raw);
      console.log(JSON.stringify({ kind: "local-workerd-resource", version: baseline ? "baseline" : "v2", mode, ...result }));
    }
  } finally { await worker.dispose(); }
}
