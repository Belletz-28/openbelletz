// scout:weekly: a deterministic summary of the week's candidate cards, no model.
// Written to scout/weekly/<end-date>.md (gitignored) and printed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dayRange, isoDay, SCOUT_DIR } from "./config";
import { paths } from "./pipeline";
import type { Candidate, CandidateFile } from "./types";

export function weekDates(end: string, days: number): string[] {
  const { start } = dayRange(end);
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(start);
    d.setDate(d.getDate() - i);
    out.push(isoDay(d));
  }
  return out;
}

export function weeklySummary(files: (CandidateFile | null)[], dates: string[]): string {
  const all: Candidate[] = files.flatMap((f) => f?.candidates ?? []);
  const L: string[] = [`# Scout, settimana ${dates[0]} – ${dates.at(-1)}`, ""];
  const ran = files.filter(Boolean).length;
  const trivial = files.filter((f) => f?.trivial).length;
  L.push(`Giorni analizzati: ${ran} su ${dates.length} (${trivial} senza attività sufficiente). Schede: ${all.length}.`, "");
  const by = <K extends string>(k: (c: Candidate) => K) => all.reduce<Record<string, number>>((m, c) => ((m[k(c)] = (m[k(c)] ?? 0) + 1), m), {});
  const fmt = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "nessuna";
  L.push(`Per sezione: ${fmt(by((c) => c.section))}.`, `Per progetto: ${fmt(by((c) => c.project || "?"))}.`, "");
  const ready = all.filter((c) => c.score >= 4 && c.numbers.some((n) => n.verified) && !c.flags.some((f) => f.startsWith("privacy"))).sort((a, b) => b.score - a.score);
  L.push("## Da scrivere per prime", "");
  if (!ready.length) L.push("Nessuna scheda con punteggio 4 o più e numeri verificati.");
  for (const c of ready.slice(0, 3)) L.push(`- \`bun run scout:draft ${c.id}\`: ${c.title} (${c.section}, ${c.score}/5)`);
  L.push("", "## Giorno per giorno", "");
  dates.forEach((d, i) => {
    const f = files[i];
    if (!f) return void L.push(`### ${d}`, "", "Non analizzato.", "");
    L.push(`### ${d}`, "", f.summary || "(nessun riassunto)", "");
    for (const c of f.candidates) {
      const nums = c.numbers.filter((n) => n.verified).map((n) => `${n.value} ${n.what}`).join("; ");
      L.push(`- **${c.id}** ${c.title} (${c.section}, ${c.score}/5, ${c.project || "?"}): ${c.why}${nums ? ` Numeri: ${nums}.` : ""}${c.flags.length ? ` Da controllare: ${c.flags.join("; ")}.` : ""}`);
    }
    if (f.dropped.length) L.push(`- scartate: ${f.dropped.map((x) => `${x.title} (${x.reason})`).join("; ")}`);
    L.push("");
  });
  return L.join("\n");
}

export function runWeekly(end: string, days = 7): { file: string; text: string } {
  const dates = weekDates(end, days);
  const files = dates.map((d) => (existsSync(paths.candidates(d)) ? (JSON.parse(readFileSync(paths.candidates(d), "utf8")) as CandidateFile) : null));
  const text = weeklySummary(files, dates);
  mkdirSync(join(SCOUT_DIR, "weekly"), { recursive: true });
  const file = join(SCOUT_DIR, "weekly", `${end}.md`);
  writeFileSync(file, `${text}\n`);
  return { file, text };
}
