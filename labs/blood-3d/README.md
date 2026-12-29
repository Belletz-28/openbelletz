# blood-3d

A low-poly island diorama: geometry, camera, lighting and water are computed in
[Blood](https://github.com/anomalyco/blood) compiled to `wasm32-unknown-unknown`; a small JavaScript host
draws it with WebGL. Static output, no dependencies at run time, no third-party requests.

Blood is early pre-alpha with no backward compatibility before 1.0. This experiment uses none of its
cryptography or TLS.

![The version 1 island by day](assets/v1-day.png)

This is version 1. The next version is described in [PLAN.md](PLAN.md).

## Build

Needs `blood` **0.0.26** exactly, Clang 16+, `wasm-ld` and Node 22+.

```sh
blood test                  # in this folder
node tools/build.mjs        # writes dist/ and metrics/build.json
node tools/browser-check.mjs # needs Playwright and Chromium
```

`ARTICLE_URL` sets the footer's journal link (default: the journal home page).

## Layout

- `src/` — Blood. `exports.blood` is the whole host interface; the module imports nothing.
- `web/` — HTML, CSS, the WebGL host and `_headers` (Cloudflare Pages).
- `tools/` — build, browser check, and `attempt.sh`, which logs a Blood command.
- `ATTEMPTS.md` — the attempt log. `metrics/` — measurements.

Blood's `ui.web` package was not used: it renders 2D interface quads and text, not 3D.

`Cross-Origin-Embedder-Policy` is omitted: the module is single-threaded and uses no `SharedArrayBuffer`.

## Measurements

| What | Value |
|---|---|
| Cold `blood build`, empty cache, 3 runs, 4 cores | 9.3–9.5 s |
| `.wasm` | 24,503 B raw, 9,219 B gzip |
| HTML + CSS + JS + WASM | 35,950 B raw, about 13.8 kB gzip |
| Frame rate | 60 fps (vsync cap), headless Chromium with **software** rendering |
| Frame rate on a real GPU or phone | not measured |
| Lighthouse 12.8.2, local | performance 95, accessibility 100, best practices 100, SEO 60 (noindex) |
| Total blocking time (software rendering) | 250 ms |

`metrics/build.json` records the last, cached build.
