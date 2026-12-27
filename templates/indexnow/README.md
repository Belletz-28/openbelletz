# indexnow-shallow-clone

Standalone script (`indexnow.ts`) for submitting changed URLs to [IndexNow](https://www.indexnow.org/) after static site deploys, with zero runtime dependencies.

## Why

Hosts such as Cloudflare Workers Builds often check out a **shallow clone** (`depth=1`), where `HEAD~1` does not exist. This script:

1. Checks whether `HEAD~1` exists locally.
2. If the repo is shallow, runs `git fetch --depth=2` to recover the previous commit without downloading full history.
3. If the fetch fails, falls back to submitting the sitemap URLs (up to IndexNow's documented 10,000-URL limit).
4. Skips quietly when `INDEXNOW_KEY` is unset or the public key file is not live yet.

## Usage

```sh
INDEXNOW_SITE=https://example.com INDEXNOW_KEY=your-key-here bun run indexnow -- --since HEAD~1 --dry-run
INDEXNOW_SITE=https://example.com INDEXNOW_KEY=your-key-here bun run indexnow -- --all --dry-run
```

You can also pass `--site https://example.com` instead of `INDEXNOW_SITE`.

Run the unit tests with:

```sh
bun test templates/indexnow
```
