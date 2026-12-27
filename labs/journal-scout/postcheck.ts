// Post-check for a scout draft: deterministic, no model. Errors block writing the draft into
// src/ (privacy) or mark it as needing work (schema, template); warnings go to the owner.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { h2Headings, missingHeadings, templateKey } from "../../src/lib/editorial";
import { journalSchema } from "../../src/lib/schemas";
import { ROOT } from "./config";
import { numberSet, unknownNumbers } from "./numbers";
import { leaks, type RedactOptions } from "./redact";
import type { Section } from "./types";

export interface CheckResult {
  /** Private data found: the draft must not be written under src/. */
  privacy: string[];
  errors: string[];
  warnings: string[];
}

/** Minimal frontmatter reader for the scalar, quoted-string and [a, b] values the scout writes. */
export function readFrontmatter(text: string): { data: Record<string, unknown>; body: string } | null {
  const m = text.replace(/^\uFEFF/, "").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return null;
  const data: Record<string, unknown> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*?)\s*$/);
    if (!kv) continue;
    const v = kv[2]!;
    if (/^".*"$/.test(v)) data[kv[1]!] = JSON.parse(v);
    else if (/^'.*'$/.test(v)) data[kv[1]!] = v.slice(1, -1).replace(/''/g, "'");
    else if (v === "true" || v === "false") data[kv[1]!] = v === "true";
    else if (/^\[.*\]$/.test(v)) data[kv[1]!] = v.slice(1, -1).split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    else data[kv[1]!] = v;
  }
  return { data, body: m[2]! };
}

function bannedWords(root = ROOT): string[] {
  let en: string[] = [];
  try {
    en = (JSON.parse(readFileSync(join(root, "translation/glossary.json"), "utf8")) as { banned: string[] }).banned;
  } catch {
    en = [];
  }
  // docs/VOICE.md §4, plus anything that sells
  const it = ["rivoluzionari\\w*", "game changer", "sbloccare il potenziale", "potentissim\\w*", "incredibil\\w*", "semplicissim\\w*", "in questo articolo", "scopri come", "il futuro è adesso",
    "servizi", "clienti", "contattami", "contattaci", "offro", "offriamo", "preventiv\\w*", "consulenz\\w*", "freelance"];
  return [...en.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), ...it];
}

const EMOJI = /\p{Extended_Pictographic}/u;

export function checkDraft(text: string, section: Section, digestText: string, redact: RedactOptions): CheckResult {
  const r: CheckResult = { privacy: leaks(text, redact), errors: [], warnings: [] };
  const fm = readFrontmatter(text);
  if (!fm) {
    r.errors.push("no frontmatter");
    return r;
  }
  const parsed = journalSchema.safeParse(fm.data);
  if (!parsed.success) r.errors.push(...parsed.error.issues.map((i) => `frontmatter ${i.path.join(".")}: ${i.message}`));
  if (fm.data.draft !== true) r.errors.push("draft must be true: the owner publishes, not the scout");
  if (section !== "lab" && fm.data.status !== undefined) r.errors.push("status is for lab entries only");
  const key = templateKey(section, typeof fm.data.format === "string" ? fm.data.format : undefined);
  const missing = missingHeadings(key, h2Headings(fm.body));
  if (missing.length) r.errors.push(`template ${key} needs "## ${missing.join('", "## ')}" in this order`);
  if (/^#\s/m.test(fm.body)) r.errors.push("body has an H1: the title comes from the frontmatter");

  const prose = `${fm.data.title ?? ""}\n${fm.data.description ?? ""}\n${fm.body}`;
  for (const w of bannedWords()) {
    const m = prose.match(new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, "iu"));
    if (m) r.errors.push(`banned wording "${m[0]}"`);
  }
  if (/!(?!\[)/.test(fm.body.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/`[^`]*`/g, ""))) r.warnings.push("exclamation mark");
  if (EMOJI.test(prose)) r.warnings.push("emoji");

  // numbers: every figure in the prose should come from the day's digest
  const checkable = prose.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\]\([^)]*\)/g, "]").replace(/\[DA VERIFICARE:[^\]]*\]/g, "");
  const unknown = unknownNumbers(checkable, numberSet(digestText));
  if (unknown.length) r.warnings.push(`numbers not in the digest: ${unknown.join(", ")}`);
  // Italian formatting: 1.829, not 1829 (years, dates, versions and code excepted)
  const plain = checkable.replace(/`[^`]*`/g, "").replace(/\d{4}-\d{2}-\d{2}/g, "");
  const unformatted = [...plain.matchAll(/(?<![\d.,])\d{4,}(?![\d.,]\d)/g)].map((m) => m[0]).filter((n) => !(n.length === 4 && Number(n) >= 1900 && Number(n) <= 2100));
  if (unformatted.length) r.warnings.push(`numbers without Italian thousands separator: ${[...new Set(unformatted)].join(", ")}`);
  const todo = (fm.body.match(/\[DA VERIFICARE/g) ?? []).length;
  if (todo) r.warnings.push(`${todo} [DA VERIFICARE] markers to resolve`);
  const words = (fm.body.match(/[\p{L}\p{N}]+/gu) ?? []).length;
  if (words < 200 || words > 1000) r.warnings.push(`${words} words (journal range 300–800)`);
  return r;
}
