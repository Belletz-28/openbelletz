// Stage 3, extract: the local model reads the redacted digest and proposes story cards.
// Everything around the model is deterministic: the trivial-day gate before it, and the
// validation after it (section, tags, numbers present in the digest, score threshold).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, type ScoutConfig } from "./config";
import { chat, parseJson, type ChatResult } from "./model";
import { numberSet, readings } from "./numbers";
import { leaks, type RedactOptions } from "./redact";
import { SECTIONS, type Candidate, type CandidateFile, type ChartSpec, type Digest, type Section } from "./types";

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();

/** Tags already used by published Italian entries: the taxonomy cards must reuse. */
export function taxonomy(root = ROOT): string[] {
  const tags = new Set<string>();
  for (const section of SECTIONS) {
    const dir = join(root, "src/content/journal", section, "it");
    let files: string[] = [];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".md"));
    } catch {
      continue;
    }
    for (const f of files) {
      const m = readFileSync(join(dir, f), "utf8").match(/^tags:\s*\[([^\]]*)\]/m);
      for (const t of m?.[1]?.split(",") ?? []) {
        const tag = t.trim().replace(/^["']|["']$/g, "");
        if (tag && tag !== "template") tags.add(tag);
      }
    }
  }
  return [...tags].sort();
}

/** A day with almost nothing in it never reaches the model. */
export function isTrivial(d: Digest, minCommits: number): boolean {
  const commits = d.repos.reduce((n, r) => n + r.commits.length, 0);
  const turns = d.sessions.reduce((n, s) => n + s.turns.filter((t) => t.outcome).length, 0);
  return commits < minCommits && d.github.length === 0 && turns < 2;
}

/** Compact plain-text view of the digest for the model, cut to `max` characters. */
export function renderDigest(d: Digest, max: number): string {
  const build = (bodyLen: number, outLen: number, promptLen: number): string => {
    const L: string[] = [`DATA: ${d.date}`, "", "## Repository (commit del giorno)"];
    for (const r of d.repos) {
      const add = r.commits.reduce((n, c) => n + c.insertions, 0);
      const del = r.commits.reduce((n, c) => n + c.deletions, 0);
      L.push(`### ${r.name} (${r.public ? "pubblico" : "privato"}): ${r.commits.length + r.truncated} commit, +${add} -${del} righe; branch: ${r.branches.join(", ")}`);
      for (const c of r.commits) {
        const b = bodyLen && c.body ? ` | ${clip(oneLine(c.body), bodyLen)}` : "";
        L.push(`- ${c.subject} [${c.files} file, +${c.insertions} -${c.deletions}; ${c.areas.join(", ")}]${b}`);
      }
    }
    if (d.github.length) {
      L.push("", "## GitHub");
      for (const g of d.github) L.push(`- ${g.kind} ${g.number ? `#${g.number} ` : ""}${g.repo.split("/").pop()} (${g.public ? "pubblico" : "privato"}) [${g.state}] ${g.title}${bodyLen && g.body ? ` | ${clip(oneLine(g.body), bodyLen)}` : ""}`);
    }
    if (d.sessions.length) {
      L.push("", "## Sessioni di lavoro con l'agente");
      for (const s of d.sessions) {
        L.push(`### ${s.project}${s.title ? `: ${s.title}` : ""} (${s.toolCalls} chiamate a strumenti)`);
        if (s.signals.length) L.push(`segnali dai test: ${s.signals.slice(0, 8).join("; ")}`);
        for (const t of s.turns) {
          L.push(`- richiesta: ${clip(oneLine(t.prompt), promptLen)}`);
          if (t.outcome && outLen) L.push(`  esito: ${clip(oneLine(t.outcome), outLen)}`);
        }
      }
    }
    return L.join("\n");
  };
  for (const [b, o, p] of [[200, 500, 300], [120, 300, 200], [0, 200, 150], [0, 120, 100], [0, 60, 80]] as const) {
    const t = build(b, o, p);
    if (t.length <= max) return t;
  }
  return clip(build(0, 40, 60), max - 1);
}

export const cardSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "cards"],
  properties: {
    summary: { type: "string" },
    cards: {
      type: "array",
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "section", "project", "why", "numbers", "tags", "chart", "image", "score"],
        properties: {
          title: { type: "string" },
          section: { type: "string", enum: [...SECTIONS] },
          project: { type: "string" },
          why: { type: "string" },
          numbers: {
            type: "array",
            maxItems: 6,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["value", "what", "source"],
              properties: { value: { type: "string" }, what: { type: "string" }, source: { type: "string" } },
            },
          },
          tags: { type: "array", maxItems: 5, items: { type: "string" } },
          chart: {
            type: "object",
            additionalProperties: false,
            required: ["title", "unit", "bars"],
            properties: {
              title: { type: "string" },
              unit: { type: "string" },
              bars: {
                type: "array",
                maxItems: 6,
                items: { type: "object", additionalProperties: false, required: ["label", "value"], properties: { label: { type: "string" }, value: { type: "number" } } },
              },
            },
          },
          image: { type: "string" },
          score: { type: "integer", minimum: 0, maximum: 5 },
        },
      },
    },
  },
} as const;

export function extractMessages(digestText: string, tags: string[]) {
  const system = `Sei l'assistente editoriale di un giornale tecnico personale scritto in italiano da uno sviluppatore che costruisce software con l'AI e misura quello che succede.
Ricevi il resoconto di una giornata di lavoro: commit, pull request, sessioni con un agente di programmazione. Il tuo unico compito è trovare le storie che meritano una voce del giornale.

Regole:
- Proponi da 0 a 4 storie. Meglio nessuna che una storia debole. Una giornata di sole piccole correzioni non ha storie.
- Una storia buona ha un problema concreto, un tentativo, un risultato misurato e un prossimo passo. Bug interessanti, scelte tecniche con un perché, esperimenti con modelli, misure di tempi o costi.
- section: "lab" per un esperimento con ipotesi e misure; "research" per una domanda con metodo e dati; "posts" per un appunto dal lavoro (cosa è successo, cosa ho capito).
- numbers: solo numeri che compaiono testualmente nel resoconto, copiati identici in value, con cosa misurano e da dove vengono (commit, PR, sessione, test). Mai inventare o calcolare numeri.
- chart: un grafico a barre solo se ci sono almeno due numeri confrontabili, con la stessa unità, già elencati in numbers; altrimenti bars vuoto.
- tags: scegli dalla tassonomia esistente: ${tags.join(", ")}. Aggiungi un tag nuovo solo se nessuno va bene.
- score da 0 a 5: 5 = storia forte con numeri e un risultato chiaro; 3 = pubblicabile; 1 = banale.
- Niente linguaggio da marketing, niente servizi o clienti, niente nomi marcati [privato].
- Scrivi titolo, why e summary in italiano, frasi brevi. why = perché interessa a uno sviluppatore che usa già l'AI.
- image: un'idea di immagine o schema, in una frase.
Rispondi solo con il JSON richiesto.`;
  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: `Resoconto della giornata:\n\n${digestText}` },
  ];
}

interface RawCard {
  title: string;
  section: string;
  project: string;
  why: string;
  numbers: { value: string; what: string; source: string }[];
  tags: string[];
  chart: ChartSpec;
  image: string;
  score: number;
}

const COMMERCIAL = /\b(servizi[oa]?|clienti|contattami|contattaci|offro|offriamo|preventiv\w*|consulenz\w*)\b/i;

/** Deterministic checks on the model's cards. Returns kept and dropped cards. */
export function validateCards(raw: { summary?: string; cards?: RawCard[] }, digestText: string, date: string, opts: { tags: string[]; minScore: number; redact: RedactOptions }) {
  const known = numberSet(digestText);
  const kept: Candidate[] = [];
  const dropped: CandidateFile["dropped"] = [];
  (raw.cards ?? []).forEach((c, i) => {
    const flags: string[] = [];
    const section: Section = (SECTIONS as readonly string[]).includes(c.section) ? (c.section as Section) : "posts";
    if (section !== c.section) flags.push(`section "${c.section}" not in schema, set to posts`);
    const lowerTags = (c.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const tags = [...new Set(lowerTags.filter((t) => opts.tags.includes(t)))];
    const newTags = [...new Set(lowerTags.filter((t) => !opts.tags.includes(t)))].slice(0, 2);
    const numbers = (c.numbers ?? []).map((n) => {
      const toks = n.value.match(/\d+(?:[.,]\d+)*/g) ?? [];
      const verified = toks.length > 0 && toks.every((t) => readings(t).some((r) => known.has(r)));
      if (!verified) flags.push(`number "${n.value}" not found in the digest`);
      return { ...n, verified };
    });
    // a chart only from the card's own verified numbers, with something worth comparing
    const cardValues = new Set(numbers.filter((n) => n.verified).flatMap((n) => (n.value.match(/\d+(?:[.,]\d+)*/g) ?? []).flatMap(readings)));
    let chart: ChartSpec | null = c.chart && c.chart.bars?.length >= 2 ? c.chart : null;
    if (chart) {
      const vals = chart.bars.map((b) => String(Math.round(b.value * 1e6) / 1e6));
      const why = !vals.every((v) => known.has(v) && cardValues.has(v))
        ? "chart values not among the card's verified numbers"
        : new Set(vals).size < 2 || Math.max(...chart.bars.map((b) => b.value)) < 10
          ? "chart compares nothing measurable"
          : "";
      if (why) {
        flags.push(`${why}: chart dropped`);
        chart = null;
      }
    }
    const text = `${c.title}\n${c.why}\n${c.image}\n${numbers.map((n) => `${n.what} ${n.source}`).join("\n")}`;
    const leak = leaks(text, opts.redact);
    if (leak.length) flags.push(...leak.map((l) => `privacy: ${l}`));
    if (COMMERCIAL.test(text)) flags.push("commercial wording");
    const score = Math.max(0, Math.min(5, Math.round(c.score ?? 0)));
    const unverified = numbers.filter((n) => !n.verified).length;
    // a card whose numbers are mostly invented, or that leaks, does not survive
    const reason =
      score < opts.minScore ? `score ${score} < ${opts.minScore}` : leak.length ? "privacy leak" : numbers.length && unverified > numbers.length / 2 ? "most numbers not in the digest" : "";
    if (reason) {
      dropped.push({ title: c.title, score, reason });
      return;
    }
    kept.push({
      id: `${date}-${kept.length + 1}`,
      date,
      title: c.title.trim(),
      section,
      why: c.why.trim(),
      project: c.project.trim(),
      numbers,
      tags,
      newTags,
      chart,
      image: c.image.trim(),
      score,
      flags: [...new Set(flags)],
    });
    void i;
  });
  kept.sort((a, b) => b.score - a.score);
  kept.forEach((k, i) => (k.id = `${date}-${i + 1}`));
  return { summary: (raw.summary ?? "").trim(), kept, dropped };
}

export async function extractDay(digest: Digest, cfg: ScoutConfig, redact: RedactOptions, model: string): Promise<CandidateFile & { stats?: ChatResult }> {
  if (!digest.redacted) throw new Error("refusing to send an unredacted digest to the model");
  if (isTrivial(digest, cfg.extract.minCommits)) {
    return { date: digest.date, model, seconds: 0, trivial: true, summary: "Giornata senza attività sufficiente: nessuna estrazione.", candidates: [], dropped: [] };
  }
  const text = renderDigest(digest, cfg.extract.maxDigestChars);
  const tags = taxonomy();
  const res = await chat(cfg.model, extractMessages(text, tags), { schema: cardSchema, maxTokens: 3000, temperature: 0.2 });
  const raw = parseJson<{ summary: string; cards: RawCard[] }>(res.text);
  const v = validateCards(raw, text, digest.date, { tags, minScore: cfg.extract.minScore, redact });
  return { date: digest.date, model, seconds: Math.round(res.seconds * 10) / 10, trivial: false, summary: v.summary, candidates: v.kept, dropped: v.dropped, stats: res };
}
