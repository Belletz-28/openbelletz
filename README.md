# openbelletz

Public code, benchmarks, and reproducible templates behind the **Lab** and **Research** entries on [buildwithbelletz.com](https://buildwithbelletz.com).

The main site repository stays private for operational reasons. Everything that can be released openly—local scripts, deterministic validators, templates, and tests—lands here instead, linked directly from each article's `repo` field.

## Structure

- [`labs/blood-3d/`](labs/blood-3d/) — Vesper, a procedural island and swarm stress test in Blood compiled to WebAssembly. [Live lab](https://labs.buildwithbelletz.com/blood-3d/) · [Article](https://buildwithbelletz.com/en/journal/lab/blood-wasm-vesper/)
- [`labs/journal-scout/`](labs/journal-scout/) — Standalone local pipeline (`collect → redact → extract → draft`) that turns a day of git commits into structured, post-checked Markdown drafts using `llama.cpp`.
- [`templates/indexnow/`](templates/indexnow/) — Standalone IndexNow submission script handling shallow build clones (`HEAD~1` fetch with sitemap fallback).

## Verification

The TypeScript scripts and tests have zero runtime dependencies and run directly with [Bun](https://bun.sh/):

```sh
bun test
```

The Blood lab has a [separate toolchain](labs/blood-3d/#build). CI runs `bun test` on every push and pull request to `main`.

## Principles

1. **Deterministic before intelligent** — Rules, redaction, schemas, and tests check everything a model should not decide.
2. **No secrets, no private data** — Example configs only; local configs, transcripts, and private repo names are excluded.
3. **Linked to measured write-ups** — Every module corresponds to a Lab or Research entry with numbers, limits, and next steps.

## License

[MIT](LICENSE)
