# indexnow-shallow-clone

Reference script (`indexnow.ts`) for submitting changed URLs to [IndexNow](https://www.indexnow.org/) after static site deploys.

## Why

Hosts such as Cloudflare Workers Builds often check out a **shallow clone** (`depth=1`), where `HEAD~1` does not exist. This script:

1. Checks whether `HEAD~1` exists locally.
2. If the repo is shallow, runs `git fetch --depth=2` to recover the previous commit without downloading full history.
3. If the fetch fails, falls back to submitting the sitemap URLs (up to IndexNow's documented 10,000-URL limit).
4. Skips quietly when `INDEXNOW_KEY` is unset or the public key file is not live yet.
