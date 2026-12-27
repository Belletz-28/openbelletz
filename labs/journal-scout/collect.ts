// Stage 1, collect: what happened on one calendar day, from local git repos, GitHub (gh)
// and Claude Code session transcripts. No model. The output is raw (not redacted) and is
// only ever written to the gitignored scout/inbox/ folder; redact.ts runs before any model.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { dayRange, expandHome, type ScoutConfig } from "./config";
import type { CommitInfo, Digest, GithubItem, RepoActivity, SessionInfo, SessionTurn } from "./types";

const run = (cmd: string, args: string[], cwd?: string): string =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
const norm = (p: string): string => resolve(p).replace(/\\/g, "/").toLowerCase();

// ---------- git ----------

export function discoverRepos(cfg: ScoutConfig["repos"]): string[] {
  const out = new Set<string>();
  for (const d of cfg.discover.map(expandHome)) {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) if (e.isDirectory() && existsSync(join(d, e.name, ".git"))) out.add(resolve(d, e.name));
  }
  for (const p of cfg.include.map(expandHome)) if (existsSync(join(p, ".git"))) out.add(resolve(p));
  const excluded = new Set(cfg.exclude.map((p) => norm(expandHome(p))));
  return [...out].filter((p) => !excluded.has(norm(p))).sort();
}

/** owner/repo from a GitHub remote URL (https or ssh), else undefined. */
export function githubSlug(url: string): string | undefined {
  const m = url.trim().match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}` : undefined;
}

/** Parses `git log --format=%x1e%H%x1f%cI%x1f%S%x1f%s%x1f%b%x1f --numstat`. */
export function parseGitLog(text: string): (CommitInfo & { ref: string })[] {
  const out: (CommitInfo & { ref: string })[] = [];
  for (const rec of text.split("\x1e").slice(1)) {
    const parts = rec.split("\x1f");
    if (parts.length < 6) continue;
    const [sha, time, ref, subject, body, stat] = parts as [string, string, string, string, string, string];
    let files = 0;
    let insertions = 0;
    let deletions = 0;
    const areas = new Map<string, number>();
    for (const line of stat.split(/\r?\n/)) {
      const m = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
      if (!m) continue;
      files++;
      const add = m[1] === "-" ? 0 : Number(m[1]);
      const del = m[2] === "-" ? 0 : Number(m[2]);
      insertions += add;
      deletions += del;
      const path = m[3]!.replace(/\{.*? => (.*?)\}/, "$1").replace(/^.* => /, "");
      const seg = path.split("/");
      const area = seg.length > 2 ? `${seg[0]}/${seg[1]}` : seg.length === 2 ? seg[0]! : "(root)";
      areas.set(area, (areas.get(area) ?? 0) + add + del);
    }
    out.push({
      sha: sha.trim().slice(0, 10),
      time,
      ref: ref.replace(/^refs\/(heads|remotes\/origin)\//, ""),
      subject: subject.trim(),
      body: clip(body.replace(/\n?Co-Authored-By:.*$/gim, "").trim(), 400),
      files,
      insertions,
      deletions,
      areas: [...areas.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([a]) => a),
    });
  }
  return out;
}

export function collectRepo(path: string, date: string, max: number): RepoActivity | null {
  const { start, end } = dayRange(date);
  let log: string;
  try {
    log = run("git", ["-C", path, "log", "--all", "--no-merges", `--since=${start.toISOString()}`, `--until=${end.toISOString()}`,
      "--format=%x1e%H%x1f%cI%x1f%S%x1f%s%x1f%b%x1f", "--numstat", "--date-order"]);
  } catch {
    return null;
  }
  const commits = parseGitLog(log).filter((c) => {
    const t = Date.parse(c.time);
    return t >= start.getTime() && t < end.getTime();
  });
  if (!commits.length) return null;
  let remote: string | undefined;
  try {
    remote = githubSlug(run("git", ["-C", path, "remote", "get-url", "origin"]));
  } catch {
    remote = undefined;
  }
  const branches = [...new Set(commits.map((c) => c.ref).filter(Boolean))].slice(0, 12);
  return {
    name: basename(path),
    remote,
    public: false,
    branches,
    commits: commits.slice(0, max).map(({ ref: _ref, ...c }) => c),
    truncated: Math.max(0, commits.length - max),
  };
}

// ---------- GitHub ----------

export class Visibility {
  private known = new Map<string, boolean>();
  constructor(private gh: (args: string[]) => string) {}
  seed(): void {
    try {
      const list = JSON.parse(this.gh(["repo", "list", "--limit", "500", "--json", "nameWithOwner,visibility"])) as { nameWithOwner: string; visibility: string }[];
      for (const r of list) this.known.set(r.nameWithOwner.toLowerCase(), r.visibility === "PUBLIC");
    } catch {
      // unknown repos stay private
    }
  }
  isPublic(slug: string | undefined): boolean {
    if (!slug) return false;
    const k = slug.toLowerCase();
    if (!this.known.has(k)) {
      try {
        this.known.set(k, JSON.parse(this.gh(["repo", "view", slug, "--json", "visibility"])).visibility === "PUBLIC");
      } catch {
        this.known.set(k, false);
      }
    }
    return this.known.get(k)!;
  }
  publicSet(): string[] {
    return [...this.known].filter(([, v]) => v).map(([k]) => k);
  }
}

interface SearchHit {
  repository: { nameWithOwner: string };
  number: number;
  title: string;
  state: string;
  url: string;
  body?: string;
}

export function collectGithub(date: string, vis: Visibility, gh: (args: string[]) => string): { items: GithubItem[]; errors: string[] } {
  const items: GithubItem[] = [];
  const errors: string[] = [];
  for (const kind of ["prs", "issues"] as const) {
    try {
      const hits = JSON.parse(gh(["search", kind, "--author", "@me", "--updated", date, "--limit", "60", "--json", "repository,number,title,state,url,body"])) as SearchHit[];
      for (const h of hits) {
        const repo = h.repository.nameWithOwner;
        items.push({ kind: kind === "prs" ? "pr" : "issue", repo, public: vis.isPublic(repo), number: h.number, title: h.title, state: h.state, url: h.url, body: clip((h.body ?? "").trim(), 500) });
      }
    } catch (e) {
      errors.push(`gh search ${kind}: ${(e as Error).message.split("\n")[0]}`);
    }
  }
  try {
    const login = gh(["api", "user", "-q", ".login"]).trim();
    const { start, end } = dayRange(date);
    const events = JSON.parse(gh(["api", `users/${login}/events?per_page=100`])) as { type: string; created_at: string; repo: { name: string }; payload: { release?: { tag_name: string; name: string; html_url: string; body?: string } } }[];
    for (const ev of events) {
      const t = Date.parse(ev.created_at);
      if (ev.type !== "ReleaseEvent" || t < start.getTime() || t >= end.getTime() || !ev.payload.release) continue;
      const r = ev.payload.release;
      items.push({ kind: "release", repo: ev.repo.name, public: vis.isPublic(ev.repo.name), title: r.name || r.tag_name, state: r.tag_name, url: r.html_url, body: clip((r.body ?? "").trim(), 500) });
    }
  } catch (e) {
    errors.push(`gh events: ${(e as Error).message.split("\n")[0]}`);
  }
  return { items, errors };
}

// ---------- Claude Code sessions ----------

const SIGNAL_PATTERNS = [
  /\b\d+ passed(?:,? \d+ (?:failed|skipped|xfailed|xpassed|deselected|warnings?|errors?))*(?: in [\d.]+s)?/g,
  /^\s*\d+ (?:pass|fail)\s*$/gm,
  /\bTests?:\s+\d+ (?:passed|failed)[^\n]{0,60}/g,
  /\b\d+ (?:tests?|checks?) (?:passed|failed)\b[^\n]{0,40}/g,
  /\bRan \d+ tests? in [\d.]+s/g,
];

export function signalsIn(text: string): string[] {
  const out: string[] = [];
  for (const re of SIGNAL_PATTERNS) for (const m of text.matchAll(re)) out.push(m[0].trim().slice(0, 120));
  return out;
}

const textOf = (content: unknown): string => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((b) => (b && typeof b === "object" && (b as { type?: string }).type === "text" ? String((b as { text?: string }).text ?? "") : "")).join("\n");
};

/** A typed prompt, cleaned of harness wrappers; null for tool results, meta and command noise. */
export function promptText(entry: { isMeta?: boolean; message?: { content?: unknown } }): string | null {
  if (entry.isMeta) return null;
  const c = entry.message?.content;
  if (Array.isArray(c) && c.some((b) => b && typeof b === "object" && (b as { type?: string }).type === "tool_result")) return null;
  let t = textOf(c);
  const cmd = t.match(/<command-name>([^<]+)<\/command-name>/);
  if (cmd) {
    const args = t.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1]?.trim();
    return `${cmd[1]!.trim()}${args ? ` ${clip(args, 200)}` : ""}`;
  }
  t = t
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<local-command-[a-z]+>[\s\S]*?<\/local-command-[a-z]+>/g, "")
    .replace(/<pasted_content[^>]*>([\s\S]*?)<\/pasted_content[^>]*>/g, (_m, inner: string) => `[incollato: ${clip(inner.trim().replace(/\s+/g, " "), 300)}]`)
    .trim();
  if (!t || t.startsWith("[Request interrupted") || t.startsWith("Caveat:")) return null;
  return t;
}

/** Repo-level project name from a session cwd: worktrees fold into their repo. */
export function projectOf(cwd: string | undefined, dirName: string): string {
  if (cwd) {
    const p = cwd.replace(/\\/g, "/").replace(/\/(?:\.claude\/worktrees|\.scratch)\/.*$/, "").replace(/\/+$/, "");
    return p.split("/").pop() || dirName;
  }
  return dirName;
}

interface Entry {
  type?: string;
  timestamp?: string;
  isSidechain?: boolean;
  isMeta?: boolean;
  cwd?: string;
  customTitle?: string;
  url?: string;
  prUrl?: string;
  message?: { role?: string; content?: unknown };
}

export function parseSession(lines: string[], start: number, end: number, dirName: string, maxTurns: number): SessionInfo | null {
  const turns: SessionTurn[] = [];
  const signals = new Set<string>();
  const prLinks = new Set<string>();
  let title: string | undefined;
  let project = dirName;
  let toolCalls = 0;
  let cur: SessionTurn | null = null;
  for (const line of lines) {
    let e: Entry;
    try {
      e = JSON.parse(line) as Entry;
    } catch {
      continue;
    }
    if (e.type === "custom-title" && e.customTitle) title = e.customTitle;
    const url = e.prUrl ?? (e.type === "pr-link" ? e.url : undefined);
    if (!e.timestamp || e.isSidechain) {
      if (url) prLinks.add(url);
      continue;
    }
    const t = Date.parse(e.timestamp);
    if (t < start || t >= end) continue;
    if (url) prLinks.add(url);
    if (e.cwd) project = projectOf(e.cwd, dirName);
    if (e.type === "user") {
      const p = promptText(e);
      if (p !== null) {
        cur = { prompt: clip(p, 500), outcome: "" };
        turns.push(cur);
        continue;
      }
      const c = e.message?.content;
      if (Array.isArray(c)) {
        for (const b of c) {
          if (!b || typeof b !== "object" || (b as { type?: string }).type !== "tool_result") continue;
          const raw = (b as { content?: unknown }).content;
          const txt = typeof raw === "string" ? raw : textOf(raw);
          for (const s of signalsIn(txt)) if (signals.size < 30) signals.add(s);
        }
      }
    } else if (e.type === "assistant") {
      const c = e.message?.content;
      if (Array.isArray(c)) toolCalls += c.filter((b) => b && typeof b === "object" && (b as { type?: string }).type === "tool_use").length;
      const txt = textOf(c).trim();
      if (txt && cur) cur.outcome = clip(txt, 700);
    }
  }
  if (!turns.length) return null;
  const kept = turns.length > maxTurns ? [...turns.slice(0, Math.ceil(maxTurns / 2)), ...turns.slice(-Math.floor(maxTurns / 2))] : turns;
  return { project, title, turns: kept, signals: [...signals], prLinks: [...prLinks].slice(0, 20), toolCalls };
}

export function collectSessions(projectsDir: string, date: string, maxTurns: number): SessionInfo[] {
  const { start, end } = dayRange(date);
  const out: SessionInfo[] = [];
  let dirs: string[] = [];
  try {
    dirs = readdirSync(projectsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return out;
  }
  for (const d of dirs) {
    const dir = join(projectsDir, d);
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".jsonl")) continue;
      const file = join(dir, f);
      if (statSync(file).mtimeMs < start.getTime()) continue;
      const s = parseSession(readFileSync(file, "utf8").split("\n"), start.getTime(), end.getTime(), d, maxTurns);
      if (s) out.push(s);
    }
  }
  return out;
}

// ---------- the day ----------

export function collectDay(cfg: ScoutConfig, date: string, opts: { gh?: (args: string[]) => string } = {}): Digest {
  const errors: string[] = [];
  const gh = opts.gh ?? ((args: string[]) => run("gh", args));
  const vis = new Visibility(gh);
  if (cfg.github.enabled) vis.seed();
  const repos: RepoActivity[] = [];
  for (const path of discoverRepos(cfg.repos)) {
    const r = collectRepo(path, date, cfg.repos.maxCommitsPerRepo);
    if (!r) continue;
    r.public = cfg.github.enabled ? vis.isPublic(r.remote) : false;
    repos.push(r);
  }
  let github: GithubItem[] = [];
  if (cfg.github.enabled) {
    const g = collectGithub(date, vis, gh);
    github = g.items;
    errors.push(...g.errors);
  }
  const sessions = cfg.claude.enabled ? collectSessions(expandHome(cfg.claude.projectsDir), date, cfg.claude.maxPromptsPerSession) : [];
  return { date, generatedAt: new Date().toISOString(), redacted: false, repos, github, sessions, errors };
}

/** Public owner/repo slugs seen while collecting; the redactor keeps links only to these. */
export const publicRepos = (d: Digest): string[] => [
  ...new Set([...d.repos.filter((r) => r.public && r.remote).map((r) => r.remote!.toLowerCase()), ...d.github.filter((g) => g.public).map((g) => g.repo.toLowerCase())]),
];
