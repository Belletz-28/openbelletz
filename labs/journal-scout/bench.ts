// Compares local models on the extraction step for one already-collected day.
//   bun scripts/scout/bench.ts --date 2026-12-20 --models a.gguf,b.gguf [--runs 1]
// Each model is served on the scout port, used, and stopped before the next one.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, SCOUT_DIR } from "./config";
import { cardSchema, extractMessages, renderDigest, taxonomy, validateCards } from "./extract";
import { chat, ensureServer, parseJson, stopServer } from "./model";
import { redactOptions } from "./pipeline";
import type { Digest } from "./types";

const arg = (k: string): string | undefined => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const date = arg("--date");
const models = arg("--models")?.split(",") ?? [];
const runs = Number(arg("--runs") ?? 1);
if (!date || !models.length) throw new Error("usage: bench.ts --date YYYY-MM-DD --models a.gguf,b.gguf");

const cfg = loadConfig();
const digest = JSON.parse(readFileSync(join(SCOUT_DIR, "inbox", `${date}.redacted.json`), "utf8")) as Digest;
const text = renderDigest(digest, cfg.extract.maxDigestChars);
const tags = taxonomy();
const ro = redactOptions(cfg, digest);
const results: unknown[] = [];

for (const m of models) {
  const t0 = performance.now();
  try {
    await ensureServer(cfg.model, m);
  } catch (e) {
    results.push({ model: m, error: `server: ${(e as Error).message.split("\n")[0]}` });
    stopServer();
    continue;
  }
  const loadSeconds = (performance.now() - t0) / 1000;
  for (let r = 0; r < runs; r++) {
    try {
      const res = await chat(cfg.model, extractMessages(text, tags), { schema: cardSchema, maxTokens: 3000 });
      let parsed: { summary: string; cards: never[] } | null = null;
      let jsonOk = true;
      try {
        parsed = parseJson(res.text);
      } catch {
        jsonOk = false;
      }
      const v = parsed ? validateCards(parsed, text, date, { tags, minScore: cfg.extract.minScore, redact: ro }) : null;
      const nums = v ? v.kept.flatMap((c) => c.numbers) : [];
      results.push({
        model: m,
        run: r + 1,
        loadSeconds: Math.round(loadSeconds),
        seconds: Math.round(res.seconds * 10) / 10,
        promptTokens: res.promptTokens,
        completionTokens: res.completionTokens,
        promptTps: Math.round(res.promptTps),
        genTps: Math.round(res.genTps * 10) / 10,
        jsonOk,
        cards: parsed?.cards.length ?? 0,
        kept: v?.kept.length ?? 0,
        numbers: nums.length,
        numbersVerified: nums.filter((n) => n.verified).length,
        flags: v?.kept.flatMap((c) => c.flags).length ?? 0,
        titles: v?.kept.map((c) => `${c.score} ${c.section}: ${c.title}`) ?? [],
        candidates: v?.kept ?? [],
        summary: parsed?.summary ?? "",
        dropped: v?.dropped ?? [],
      });
    } catch (e) {
      results.push({ model: m, run: r + 1, error: (e as Error).message.split("\n")[0] });
    }
  }
  stopServer();
}
mkdirSync(join(SCOUT_DIR, "reports"), { recursive: true });
const out = join(SCOUT_DIR, "reports", `bench-${date}.json`);
writeFileSync(out, JSON.stringify({ date, digestChars: text.length, results }, null, 2));
console.log(JSON.stringify(results, null, 2));
console.log(`\nwritten ${out}`);
