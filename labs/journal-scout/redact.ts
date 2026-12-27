// Stage 2, redact: deterministic, no model. Runs on every string of the digest before any
// model sees it, and again (as a check) on drafts. Order matters: secrets first (they may
// contain anything), then emails, links, paths, then names.
import { hostname, userInfo } from "node:os";
import type { Digest } from "./types";

export interface RedactOptions {
  /** Client and private names: removed wherever they occur, case-insensitive, also inside words and paths. */
  denylist: string[];
  /** OS account names to remove (the current one is always added). */
  usernames: string[];
  /** Machine names to remove (the current one is always added). */
  hostnames: string[];
  /** owner/repo slugs (lowercase) that GitHub reports public. Links to any other repo are removed. */
  publicRepos: string[];
}

export const MARK = {
  secret: "[secret]",
  email: "[email]",
  user: "[user]",
  host: "[host]",
  private: "[privato]",
  ip: "[ip]",
} as const;

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches a denylisted name with any separator between its parts: "Widget Tracker", "widget-tracker", "WidgetTracker". */
export function denyPattern(term: string): RegExp {
  const parts = term
    .trim()
    .split(/[\s\-_.]+|(?<=[a-z])(?=[A-Z])/)
    .filter(Boolean)
    .map(escapeRe);
  return new RegExp(parts.join("[\\s\\-_.]*"), "gi");
}

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g,
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_\-]{16,}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9\-]{10,}/g,
  /\bAIza[0-9A-Za-z_\-]{30,}/g,
  /\beyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}/g,
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/\-]{16,}=*/g,
  // key = value / key: value for names that are secrets by convention
  /\b([A-Za-z0-9_]*(?:api[_-]?key|secret|token|passw(?:or)?d|pwd|credential|authorization|auth[_-]?token)s?)(\s*["']?\s*[:=]\s*["']?)(?!\[secret\])(?=[^\s"',;]*[A-Za-z])[^\s"',;]{8,}/gi,
  // connection strings with inline credentials
  /\b([a-z][a-z0-9+.\-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi,
];

/** Long mixed-case alphanumeric runs (API keys, opaque tokens). Hex hashes and UUIDs are left alone. */
const OPAQUE = /\b[A-Za-z0-9_\-]{32,}\b/g;
const charClass = (c: string): number => (/[a-z]/.test(c) ? 0 : /[A-Z]/.test(c) ? 1 : /\d/.test(c) ? 2 : 3);
/** Random tokens switch between lower, upper and digits often; names and paths do not. */
export function looksOpaque(s: string): boolean {
  if (/^[0-9a-f\-]+$/i.test(s) || !/[a-z]/.test(s) || !/[A-Z]/.test(s) || !/\d/.test(s)) return false;
  // count class switches inside each [A-Za-z0-9] run only: separators are not randomness
  let changes = 0;
  let len = 0;
  for (const seg of s.split(/[^A-Za-z0-9]+/)) {
    len += seg.length;
    for (let i = 1; i < seg.length; i++) if (charClass(seg[i]!) !== charClass(seg[i - 1]!)) changes++;
  }
  return len > 0 && changes / len >= 0.3;
}

export function redactSecrets(s: string): string {
  let out = s;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (m, a?: string, b?: string) => {
      if (typeof a === "string" && typeof b === "string") return `${a}${b}${MARK.secret}`;
      if (typeof a === "string" && /:\/\/$/.test(a)) return `${a}${MARK.secret}@`;
      return MARK.secret;
    });
  }
  return out.replace(OPAQUE, (m) => (looksOpaque(m) ? MARK.secret : m));
}

export const EMAIL = /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/g;

/** Windows, Git Bash, WSL, macOS and Linux home paths, plus Claude's encoded project folder names. */
const HOME_PATHS: RegExp[] = [
  /\b[A-Za-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+[^\\/\s"'`<>|:*?]+/gi,
  /(?<![\w.])\/(?:[a-z]|mnt\/[a-z])\/Users\/[^/\s"'`]+/gi,
  /(?<![\w.])\/(?:Users|home)\/[^/\s"'`]+/g,
  /\b[A-Za-z]--Users-[A-Za-z0-9_.]+(?=-|\b)/g,
];

/** Any other absolute drive path keeps only its last two segments. */
const DRIVE_PATH = /\b[A-Za-z]:[\\/](?:[^\\/\s"'`<>|:*?]+[\\/])*[^\\/\s"'`<>|:*?]*/g;

export function redactPaths(s: string): string {
  let out = s;
  for (const re of HOME_PATHS) out = out.replace(re, "~");
  out = out.replace(DRIVE_PATH, (m) => {
    const seg = m.split(/[\\/]+/).filter(Boolean).slice(1);
    return seg.length ? `…/${seg.slice(-2).join("/")}` : "…";
  });
  return out.replace(/~\\+/g, "~/").replace(/~-(?=[A-Za-z])/g, "~/");
}

/** GitHub links to repos not known to be public become the bare repo name, marked private. */
export function redactLinks(s: string, publicRepos: string[]): string {
  const pub = new Set(publicRepos.map((r) => r.toLowerCase()));
  return s.replace(/(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.\-]+)\/([A-Za-z0-9_.\-]+?)(?:\.git)?(?=[/#?\s)\]"'`,;.]|$)(?:[/#?][^\s)\]"'`,;]*[^\s)\]"'`,;.])?/gi, (m, owner: string, repo: string) =>
    pub.has(`${owner}/${repo}`.toLowerCase()) ? m : `${repo} (repo privato)`,
  );
}

const PRIVATE_IP = /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/g;

export function defaultIdentity(): { usernames: string[]; hostnames: string[] } {
  const u = new Set<string>();
  const h = new Set<string>();
  try {
    u.add(userInfo().username);
  } catch {
    // no account info available
  }
  if (process.env.USERNAME) u.add(process.env.USERNAME);
  if (process.env.USER) u.add(process.env.USER);
  h.add(hostname());
  if (process.env.COMPUTERNAME) h.add(process.env.COMPUTERNAME);
  return { usernames: [...u].filter((x) => x.length >= 3), hostnames: [...h].filter((x) => x.length >= 3) };
}

const word = (t: string): RegExp => new RegExp(`(?<![A-Za-z0-9])${escapeRe(t)}(?![A-Za-z0-9])`, "gi");

export function redactString(input: string, o: RedactOptions): string {
  let s = redactSecrets(input);
  s = s.replace(EMAIL, MARK.email);
  s = redactLinks(s, o.publicRepos);
  // denylist before paths: a private name inside a path must not survive as the kept segment
  for (const t of o.denylist) if (t.trim()) s = s.replace(denyPattern(t), MARK.private);
  s = redactPaths(s);
  for (const h of o.hostnames) if (h.trim()) s = s.replace(word(h), MARK.host);
  for (const u of o.usernames) if (u.trim()) s = s.replace(word(u), MARK.user);
  return s.replace(PRIVATE_IP, MARK.ip);
}

/** Every string in a JSON value, keys included, through redactString. */
export function redactValue<T>(v: T, o: RedactOptions): T {
  if (typeof v === "string") return redactString(v, o) as T;
  if (Array.isArray(v)) return v.map((x) => redactValue(x, o)) as T;
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[redactString(k, o)] = redactValue(x, o);
    return out as T;
  }
  return v;
}

export function redactDigest(d: Digest, o: RedactOptions): Digest {
  const out = redactValue(d, o);
  // private repos may be described but never linked: drop the raw URL fields entirely
  out.github = out.github.map((g) => (g.public ? g : { ...g, url: "" }));
  out.repos = out.repos.map((r) => (r.public ? r : { ...r, remote: undefined }));
  out.sessions = out.sessions.map((s) => ({ ...s, prLinks: s.prLinks.filter((l) => l.includes("github.com")) }));
  out.redacted = true;
  return out;
}

/** What still looks private in a text. Empty means clean. Used by the post-check and tests. */
export function leaks(text: string, o: RedactOptions): string[] {
  const found: string[] = [];
  for (const t of o.denylist) if (t.trim() && denyPattern(t).test(text)) found.push(`denylisted name "${t}"`);
  for (const re of HOME_PATHS) {
    re.lastIndex = 0;
    const m = text.match(re);
    if (m) found.push(`user path ${m[0]}`);
  }
  const drive = text.match(/\b[A-Za-z]:[\\/][^\s"'`]*/);
  if (drive) found.push(`absolute path ${drive[0]}`);
  for (const u of o.usernames) if (u.trim() && word(u).test(text)) found.push(`username "${u}"`);
  for (const h of o.hostnames) if (h.trim() && word(h).test(text)) found.push(`hostname "${h}"`);
  const mail = text.match(EMAIL);
  if (mail) found.push(`email ${mail[0]}`);
  if (redactSecrets(text) !== text) found.push("secret-like token");
  if (redactLinks(text, o.publicRepos) !== text) found.push("link to a private repo");
  return found;
}
