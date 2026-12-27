// Scout configuration: sources.example.json (or sources.json) deep-merged with
// sources.local.json (gitignored, real paths and denylist). Only node: modules.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export interface ScoutConfig {
  repos: { discover: string[]; include: string[]; exclude: string[]; maxCommitsPerRepo: number };
  github: { enabled: boolean };
  claude: { enabled: boolean; projectsDir: string; maxPromptsPerSession: number };
  redact: { denylist: string[]; usernames: string[]; hostnames: string[] };
  model: { file: string; port: number; ctx: number };
  extract: { minCommits: number; minScore: number; maxDigestChars: number };
}

export const ROOT = resolve(import.meta.dirname, "../..");
export const SCOUT_DIR = import.meta.dirname;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Objects merge key by key; arrays and scalars in `over` replace those in `base`. */
export function deepMerge(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (k.startsWith("$")) continue;
    out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k] as Json, v) : v;
  }
  return out;
}

export const expandHome = (p: string): string => (p === "~" || p.startsWith("~/") || p.startsWith("~\\") ? join(homedir(), p.slice(1)) : p);

export function loadConfig(dir = SCOUT_DIR): ScoutConfig {
  const basePath = existsSync(join(dir, "sources.json")) ? join(dir, "sources.json") : join(dir, "sources.example.json");
  const base = JSON.parse(readFileSync(basePath, "utf8")) as Json;
  const localPath = join(dir, "sources.local.json");
  const local = existsSync(localPath) ? (JSON.parse(readFileSync(localPath, "utf8")) as Json) : {};
  return deepMerge(base, local) as unknown as ScoutConfig;
}

/** True when the real local config exists; without it the scout runs on example values. */
export const hasLocalConfig = (dir = SCOUT_DIR): boolean => existsSync(join(dir, "sources.local.json"));

/** Calendar day in local time, as [start, end) in ms, from YYYY-MM-DD. */
export function dayRange(date: string): { start: Date; end: Date } {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`bad date ${date}, expected YYYY-MM-DD`);
  const start = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

export const isoDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function yesterday(now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() - 1);
  return isoDay(d);
}
