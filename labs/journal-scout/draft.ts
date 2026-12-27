// Stage 4, draft: one candidate card -> an Italian draft entry in the owner's voice.
// The model writes title, description and body; everything else is deterministic:
// frontmatter, slug, chart, post-check, and the decision to write into src/ at all.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { skeleton, templateKey, templates } from "./editorial";
import { barChartSvg, chartAlt } from "./chart";
import { SCOUT_DIR, type ScoutConfig } from "./config";
import { renderDigest } from "./extract";
import { chat, ensureServer, modelId, parseJson, stopServer } from "./model";
import { paths, redactOptions } from "./pipeline";
import { leaks } from "./redact";
import { checkDraft, type CheckResult } from "./postcheck";
import type { Candidate, CandidateFile, Digest, Section } from "./types";

export function slugify(title: string): string {
  const s = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // short words and bare numbers make poor slugs; "mt3" and "7b" stay
  const words = s.split("-").filter((w) => (w.length > 2 || /\d/.test(w)) && !/^\d+$/.test(w));
  let out = "";
  for (const w of words) if ((out ? `${out}-${w}` : w).length <= 60) out = out ? `${out}-${w}` : w;
  return out || "bozza";
}

export function uniqueSlug(section: Section, base: string, dir = join(SCOUT_DIR, "drafts")): string {
  const taken = (s: string) => existsSync(join(dir, section, `${s}.md`)) || existsSync(join(dir, "media", `${s}.svg`));
  let s = base;
  for (let i = 2; taken(s); i++) s = `${base}-${i}`;
  return s;
}

/** Published Italian entries of the section, shortest first, as few-shot examples. */
export function examples(section: Section, n: number, dir = join(SCOUT_DIR, "examples", section)): string[] {
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".md") && !f.includes("template"));
  } catch {
    return [];
  }
  return files
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .filter((t) => !/^draft:\s*true/m.test(t))
    .sort((a, b) => a.length - b.length)
    .slice(0, n)
    .map((t) => t.replace(/^---[\s\S]*?---\s*/, "").slice(0, 5000));
}

/** The digest restricted to the candidate's project, when that leaves anything. */
export function digestFor(d: Digest, project: string): Digest {
  const p = project.toLowerCase();
  const hit = (name: string) => !!p && (name.toLowerCase().includes(p) || p.includes(name.toLowerCase()));
  const repos = d.repos.filter((r) => hit(r.name));
  const sessions = d.sessions.filter((s) => hit(s.project));
  const github = d.github.filter((g) => hit(g.repo.split("/").pop() ?? ""));
  return repos.length || sessions.length || github.length ? { ...d, repos, sessions, github } : d;
}

const draftSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description", "body"],
  properties: { title: { type: "string" }, description: { type: "string" }, body: { type: "string" } },
} as const;

export function draftMessages(c: Candidate, digestText: string, style: string, shots: string[]) {
  const key = templateKey(c.section, c.section === "posts" ? "note" : undefined);
  const headings = (templates[key].required as string[]).map((h) => `## ${h}`).join(", ");
  const system = `Scrivi in italiano una bozza per il giornale tecnico di Belletz, uno sviluppatore che costruisce software con l'AI e misura quello che succede. Segui questa guida di stile alla lettera:

${style}

Regole per questa bozza:
- Sezione: ${c.section}. Il corpo usa questi titoli ##, in quest'ordine: ${headings}. Niente titolo #.
- Scheletro della sezione, con la guida sotto ogni titolo:
${skeleton(key)}
- Usa solo fatti e numeri presenti nel resoconto e nella scheda. Dove manca un dato scrivi [DA VERIFICARE: cosa manca].
- Numeri in formato italiano, copiati dal resoconto senza cambiarli.
- Non citare nomi marcati [privato] né link a repository private.
- Non aggiungere immagini: il grafico lo inserisce il sistema.
- title: massimo 100 caratteri, dice il contenuto. description: una frase concreta, massimo 220 caratteri.
Rispondi solo con il JSON richiesto: title, description, body (Markdown).`;
  const ex = shots.map((s, i) => `Esempio ${i + 1} di voce pubblicata (stessa sezione):\n\n${s}`).join("\n\n---\n\n");
  const card = JSON.stringify({ title: c.title, why: c.why, progetto: c.project, numeri: c.numbers.filter((n) => n.verified), immagine: c.image }, null, 1);
  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: `${ex}\n\n---\n\nScheda della storia:\n${card}\n\nResoconto della giornata (${c.date}):\n${digestText}\n\nScrivi la bozza.` },
  ];
}

/** Puts the chart after the first paragraph of the results section (or the first section). */
export function insertChart(body: string, image: string, section: Section): string {
  const target = section === "lab" ? "Risultato" : section === "research" ? "Risultati" : "Cosa è successo";
  const lines = body.split("\n");
  let i = lines.findIndex((l) => l.trim() === `## ${target}`);
  if (i < 0) i = lines.findIndex((l) => l.startsWith("## "));
  if (i < 0) return `${image}\n\n${body}`;
  let j = i + 1;
  while (j < lines.length && !lines[j]!.trim()) j++;
  while (j < lines.length && lines[j]!.trim() && !lines[j]!.startsWith("## ")) j++;
  lines.splice(j, 0, "", image);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

const q = (s: string): string => JSON.stringify(s);

export function buildEntry(c: Candidate, out: { title: string; description: string; body: string }, chartPath: string | null): string {
  const fm = [
    "---",
    `title: ${q(out.title.trim().slice(0, 120))}`,
    `description: ${q(out.description.trim().slice(0, 240))}`,
    `pubDate: ${c.date}`,
    `tags: [${c.tags.join(", ")}]`,
    "draft: true",
  ];
  if (c.section === "posts") fm.push("format: note");
  if (c.section === "lab") fm.push("status: running");
  fm.push("---", "");
  let body = out.body
    .replace(/^\s*---[\s\S]*?---\s*/, "")
    .replace(/^#\s.*\n+/m, "")
    .replace(/!\[[^\]]*\]\([^)]*\)\n?/g, "")
    .trim();
  if (chartPath && c.chart) body = insertChart(body, `![${chartAlt(c.chart)}](${chartPath})`, c.section);
  return `${fm.join("\n")}\n${body}\n`;
}

export interface DraftResult {
  file: string | null;
  rejected: string | null;
  chart: string | null;
  check: CheckResult;
  seconds: number;
  model: string;
}

export async function draftCandidate(cfg: ScoutConfig, id: string, log = (s: string) => console.error(s)): Promise<DraftResult> {
  const date = id.match(/^(\d{4}-\d{2}-\d{2})-\d+$/)?.[1];
  if (!date) throw new Error(`bad candidate id ${id}, expected YYYY-MM-DD-N`);
  const file = JSON.parse(readFileSync(paths.candidates(date), "utf8")) as CandidateFile;
  const c = file.candidates.find((x) => x.id === id);
  if (!c) throw new Error(`no candidate ${id} in ${paths.candidates(date)}`);
  const digest = JSON.parse(readFileSync(paths.redacted(date), "utf8")) as Digest;
  if (!digest.redacted) throw new Error("digest is not redacted");
  const ro = redactOptions(cfg, digest);
  const fullText = renderDigest(digest, cfg.extract.maxDigestChars);
  const sliceText = renderDigest(digestFor(digest, c.project), 9000);
  const style = readFileSync(join(SCOUT_DIR, "style.md"), "utf8");
  const shots = examples(c.section, 2);

  const started = await ensureServer(cfg.model);
  let res;
  let model = cfg.model.file;
  try {
    model = (await modelId(cfg.model)) ?? model;
    res = await chat(cfg.model, draftMessages(c, sliceText, style, shots), { schema: draftSchema, maxTokens: 3000, temperature: 0.4 });
  } finally {
    if (started) stopServer();
  }
  const out = parseJson<{ title: string; description: string; body: string }>(res.text);
  const slug = uniqueSlug(c.section, slugify(out.title || c.title));
  const chartRel = c.chart ? `/journal/media/${slug}.svg` : null;
  const entry = buildEntry(c, out, chartRel);
  const svg = c.chart ? barChartSvg(c.chart, `Fonte: attività del ${date}, ${c.project || "repository locali"}`) : null;
  const check = checkDraft(entry, c.section, fullText, ro);
  if (svg) check.privacy.push(...leaks(svg, ro).map((l) => `chart: ${l}`));
  mkdirSync(join(SCOUT_DIR, "reports"), { recursive: true });
  const result: DraftResult = { file: null, rejected: null, chart: null, check, seconds: Math.round(res.seconds * 10) / 10, model };
  if (check.privacy.length) {
    // never let private data reach a tracked folder
    result.rejected = join(SCOUT_DIR, "reports", `${slug}.rejected.md`);
    writeFileSync(result.rejected, entry);
  } else {
    const draftsDir = join(SCOUT_DIR, "drafts", c.section);
    mkdirSync(draftsDir, { recursive: true });
    result.file = join(draftsDir, `${slug}.md`);
    writeFileSync(result.file, entry);
    if (svg && chartRel) {
      const mediaDir = join(SCOUT_DIR, "drafts", "media");
      mkdirSync(mediaDir, { recursive: true });
      result.chart = join(mediaDir, `${slug}.svg`);
      writeFileSync(result.chart, svg!);
    }
  }
  writeFileSync(join(SCOUT_DIR, "reports", `${slug}.check.json`), `${JSON.stringify({ id, model, seconds: result.seconds, ...check }, null, 2)}\n`);
  log(`draft: ${res.completionTokens} tokens in ${res.seconds.toFixed(1)} s with ${model}`);
  return result;
}
