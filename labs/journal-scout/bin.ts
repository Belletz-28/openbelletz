// Journal scout CLI (docs/SCOUT.md).
//   bun run scout:day [--date YYYY-MM-DD] [--reuse] [--no-model]
//   bun run scout:draft <candidate-id>
//   bun run scout:weekly [--end YYYY-MM-DD] [--days 7]
import { loadConfig, yesterday } from "./config";
import { draftCandidate } from "./draft";
import { runDay } from "./pipeline";
import { runWeekly } from "./weekly";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (k: string): boolean => rest.includes(k);
const opt = (k: string): string | undefined => {
  const i = rest.indexOf(k);
  return i >= 0 ? rest[i + 1] : rest.find((a) => a.startsWith(`${k}=`))?.slice(k.length + 1);
};

async function main(): Promise<number> {
  const cfg = loadConfig();
  if (cmd === "day") {
    const date = opt("--date") ?? yesterday();
    const { candidates } = await runDay(cfg, { date, reuse: flag("--reuse"), noModel: flag("--no-model") });
    if (candidates) {
      console.log(`\n${date}: ${candidates.summary}`);
      for (const c of candidates.candidates) {
        console.log(`  ${c.id}  [${c.section}, ${c.score}/5] ${c.title}`);
        if (c.flags.length) console.log(`      da controllare: ${c.flags.join("; ")}`);
      }
      if (candidates.candidates.length) console.log(`\nNext: bun run scout:draft ${candidates.candidates[0]!.id}`);
    }
    return 0;
  }
  if (cmd === "draft") {
    const id = rest.find((a) => !a.startsWith("--"));
    if (!id) throw new Error("usage: scout:draft <candidate-id>");
    const r = await draftCandidate(cfg, id);
    if (r.rejected) {
      console.log(`Draft NOT written under src/: private data found (${r.check.privacy.join("; ")}). Review ${r.rejected}.`);
      return 1;
    }
    console.log(`Draft: ${r.file}${r.chart ? `\nChart: ${r.chart}` : ""}`);
    for (const e of r.check.errors) console.log(`  error: ${e}`);
    for (const w of r.check.warnings) console.log(`  warning: ${w}`);
    console.log("\nNext: review the Italian draft, then `bun run i18n:auto` to generate the English version.");
    return r.check.errors.length ? 1 : 0;
  }
  if (cmd === "weekly") {
    const { file, text } = runWeekly(opt("--end") ?? yesterday(), Number(opt("--days") ?? 7));
    console.log(text);
    console.error(`written ${file}`);
    return 0;
  }
  console.error("usage: bin.ts day|draft|weekly (see docs/SCOUT.md)");
  return 2;
}

main().then(
  (code) => process.exit(code),
  (e: Error) => {
    console.error(`scout: ${e.message}`);
    process.exit(1);
  },
);
