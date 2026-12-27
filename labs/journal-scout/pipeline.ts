// scout:day = collect -> redact -> extract, with files under the gitignored folders in SCOUT_DIR.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hasLocalConfig, SCOUT_DIR, type ScoutConfig } from "./config";
import { collectDay, publicRepos } from "./collect";
import { extractDay, isTrivial } from "./extract";
import { ensureServer, modelId, stopServer } from "./model";
import { defaultIdentity, leaks, redactDigest, type RedactOptions } from "./redact";
import type { CandidateFile, Digest } from "./types";

export const paths = {
  raw: (date: string) => join(SCOUT_DIR, "inbox", `${date}.json`),
  redacted: (date: string) => join(SCOUT_DIR, "inbox", `${date}.redacted.json`),
  candidates: (date: string) => join(SCOUT_DIR, "candidates", `${date}.json`),
};

export function redactOptions(cfg: ScoutConfig, d: Digest): RedactOptions {
  const id = defaultIdentity();
  return {
    denylist: cfg.redact.denylist,
    usernames: [...new Set([...cfg.redact.usernames, ...id.usernames])],
    hostnames: [...new Set([...cfg.redact.hostnames, ...id.hostnames])],
    publicRepos: publicRepos(d),
  };
}

const writeJson = (file: string, v: unknown): void => {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, `${JSON.stringify(v, null, 2)}\n`);
};

export interface DayOptions {
  date: string;
  /** Reuse an existing raw digest instead of collecting again. */
  reuse?: boolean;
  /** Stop after redaction. */
  noModel?: boolean;
  log?: (s: string) => void;
}

export async function runDay(cfg: ScoutConfig, o: DayOptions): Promise<{ digest: Digest; candidates: CandidateFile | null }> {
  const log = o.log ?? ((s: string) => console.error(s));
  if (!hasLocalConfig()) log("note: sources.local.json is missing, running on sources.example.json (example denylist).");
  let raw: Digest;
  if (o.reuse && existsSync(paths.raw(o.date))) {
    raw = JSON.parse(readFileSync(paths.raw(o.date), "utf8")) as Digest;
    log(`collect: reused ${paths.raw(o.date)}`);
  } else {
    const t0 = performance.now();
    raw = collectDay(cfg, o.date);
    writeJson(paths.raw(o.date), raw);
    log(`collect: ${raw.repos.length} repos, ${raw.github.length} GitHub items, ${raw.sessions.length} sessions in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  }
  const ro = redactOptions(cfg, raw);
  const digest = redactDigest(raw, ro);
  const remaining = leaks(JSON.stringify(digest), ro);
  if (remaining.length) throw new Error(`redaction left private data, stopping before the model: ${remaining.join("; ")}`);
  writeJson(paths.redacted(o.date), digest);
  log(`redact: ok, written ${paths.redacted(o.date)}`);
  if (o.noModel) return { digest, candidates: null };

  let candidates: CandidateFile;
  if (isTrivial(digest, cfg.extract.minCommits)) {
    candidates = await extractDay(digest, cfg, ro, cfg.model.file);
  } else {
    const started = await ensureServer(cfg.model);
    try {
      const id = (await modelId(cfg.model)) ?? cfg.model.file;
      const { stats, ...rest } = await extractDay(digest, cfg, ro, id);
      candidates = rest;
      if (stats) log(`extract: ${stats.promptTokens} prompt tokens, ${stats.completionTokens} generated, ${stats.seconds.toFixed(1)} s (${stats.genTps.toFixed(1)} tok/s)`);
    } finally {
      if (started) stopServer();
    }
  }
  writeJson(paths.candidates(o.date), candidates);
  log(`extract: ${candidates.candidates.length} candidates, ${candidates.dropped.length} dropped${candidates.trivial ? " (trivial day)" : ""}, written ${paths.candidates(o.date)}`);
  return { digest, candidates };
}
