// Tells IndexNow engines (Bing, Yandex, Seznam, Naver; Bing feeds Copilot and ChatGPT search)
// which journal pages changed, so they recrawl them without waiting. Google does not use
// IndexNow: Search Console and the sitemap still cover it.
// Off unless INDEXNOW_KEY is set; the site then publishes /<key>.txt (src/pages/[key].txt.ts).
//   bun templates/indexnow/indexnow.ts --since <git-ref> [--dry-run] [--site https://example.com]
//   bun templates/indexnow/indexnow.ts --all [--dry-run] [--site https://example.com]
//
// Set INDEXNOW_SITE (or pass --site) and INDEXNOW_KEY in your environment.
// Only node: modules.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

export const DEFAULT_SITE = "https://example.com";
export const KEY_RE = /^[A-Za-z0-9-]{8,128}$/;
const ENDPOINT = "https://api.indexnow.org/indexnow";

export function normalizeSite(site: string): string {
  const s = site.trim().replace(/\/+$/, "");
  const u = new URL(s);
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new Error(`INDEXNOW_SITE must be an http(s) URL, got ${site}`);
  }
  return u.origin;
}

/** Journal page URLs for the changed content files. Drafts and removed files are skipped. */
export function changedUrls(files: string[], read: (path: string) => string | null, site = DEFAULT_SITE): string[] {
  const base = normalizeSite(site);
  const urls = new Set<string>();
  for (const file of files) {
    const m = file.match(/^src\/content\/journal\/(posts|research|lab)\/(en|it)\/(.+)\.mdx?$/);
    if (!m) continue;
    const text = read(file);
    if (text === null) continue;
    const fm = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/^---\s*$/m)[1] ?? "";
    if (/^draft:\s*(true|yes|on)\s*(#.*)?$/im.test(fm)) continue;
    const [, section, lang, slug] = m;
    urls.add(`${base}/${lang}/journal/${section}/${slug}/`);
    urls.add(`${base}/${lang}/journal/${section}/`);
    urls.add(`${base}/${lang}/journal/`);
  }
  return [...urls].sort();
}

/** Home pages, when a push changes what they show (project cards, copy, sections). */
export function sitePageUrls(files: string[], site = DEFAULT_SITE): string[] {
  const base = normalizeSite(site);
  const home = files.some((f) => /^src\/(i18n\/|components\/localized\/|pages\/\[lang\]\/index\.astro$)/.test(f));
  return home ? [`${base}/en/`, `${base}/it/`] : [];
}

/** <loc> values of a sitemap or sitemap index. */
export function sitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

/** Every page URL in dist/sitemap-index.xml and the sitemaps it lists. */
export function allSitemapUrls(read: (path: string) => string | null, dist = "dist", site = DEFAULT_SITE): string[] {
  const base = normalizeSite(site);
  const index = read(`${dist}/sitemap-index.xml`);
  if (index === null) throw new Error(`${dist}/sitemap-index.xml not found: run bun run build first`);
  const urls = new Set<string>();
  for (const sm of sitemapLocs(index)) {
    const xml = read(`${dist}${new URL(sm).pathname}`);
    if (xml === null) throw new Error(`${sm} is listed but not in ${dist}/`);
    for (const u of sitemapLocs(xml)) if (u.startsWith(`${base}/`)) urls.add(u);
  }
  return [...urls].sort();
}

const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim();

function hasCommit(ref: string): boolean {
  try {
    git("cat-file", "-e", `${ref}^{commit}`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Workers Builds clones one commit, so HEAD~1 is missing there: fetch HEAD again with its
 * parents. "unavailable" means the clone is shallow and the fetch did not help.
 */
function findCommit(ref: string): "found" | "missing" | "unavailable" {
  if (hasCommit(ref)) return "found";
  if (git("rev-parse", "--is-shallow-repository") !== "true") return "missing";
  try {
    git("fetch", "--quiet", "--no-tags", "--depth=2", "origin", git("rev-parse", "HEAD"));
  } catch {
    // no network or no credentials left in the build: handled by the caller
  }
  return hasCommit(ref) ? "found" : "unavailable";
}

export function payload(key: string, urlList: string[], site = DEFAULT_SITE) {
  const base = normalizeSite(site);
  const host = new URL(base).host;
  return { host, key, keyLocation: `${base}/${key}.txt`, urlList };
}

async function main() {
  const args = process.argv.slice(2);
  const sinceIdx = args.indexOf("--since");
  const since = sinceIdx >= 0 ? args[sinceIdx + 1] : undefined;
  const siteIdx = args.indexOf("--site");
  const siteRaw = (siteIdx >= 0 ? args[siteIdx + 1] : undefined) ?? process.env.INDEXNOW_SITE ?? DEFAULT_SITE;
  const site = normalizeSite(siteRaw);
  const dryRun = args.includes("--dry-run");
  const all = args.includes("--all");
  const key = process.env.INDEXNOW_KEY?.trim();
  if (!key) {
    console.log("indexnow: skipped (INDEXNOW_KEY not set)");
    return;
  }
  if (!KEY_RE.test(key)) throw new Error("INDEXNOW_KEY must be 8-128 letters, digits or dashes");
  const read = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : null);
  let urls: string[];
  if (all) {
    // IndexNow accepts up to 10,000 URLs per request.
    urls = allSitemapUrls(read, "dist", site).slice(0, 10_000);
  } else {
    if (!since || since.startsWith("--") || /^0+$/.test(since)) {
      console.log("indexnow: skipped (no --since commit to diff against)");
      return;
    }
    const base = findCommit(since);
    if (base === "missing") {
      console.log(`indexnow: skipped (${since} does not exist, e.g. after a force push)`);
      return;
    }
    if (base === "unavailable") {
      console.log(`indexnow: ${since} could not be fetched into this shallow clone, submitting the whole sitemap`);
      urls = allSitemapUrls(read, "dist", site).slice(0, 10_000);
    } else {
      const files = git("diff", "--name-only", `${since}..HEAD`, "--", "src/content/journal", "src/i18n", "src/components/localized", "src/pages")
        .split("\n")
        .filter(Boolean);
      urls = [...new Set([...changedUrls(files, read, site), ...sitePageUrls(files, site)])].sort();
    }
  }
  if (urls.length === 0) {
    console.log("indexnow: no published page changed");
    return;
  }
  const body = payload(key, urls, site);
  if (dryRun) {
    console.log(JSON.stringify(body, null, 2));
    return;
  }
  // Only ping when the live site already serves the key: before launch (domain not
  // registered) or before the deploy finished, engines would reject the key anyway.
  const live = await fetch(body.keyLocation, { redirect: "error" })
    .then(async (r) => r.ok && (await r.text()).trim() === key)
    .catch(() => false);
  if (!live) {
    console.log(`indexnow: skipped (${body.keyLocation} is not live yet)`);
    return;
  }
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
    redirect: "error",
  });
  // 200 OK and 202 Accepted (key still being verified) are both success.
  if (res.status !== 200 && res.status !== 202) throw new Error(`indexnow: HTTP ${res.status} ${await res.text()}`);
  console.log(`indexnow: submitted ${urls.length} URL(s), HTTP ${res.status}`);
}

if (import.meta.main) {
  main().catch((e) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
