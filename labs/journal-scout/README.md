# journal-scout

Standalone local pipeline that turns one day of work into a post-checked Italian journal draft (`draft: true`) using `llama.cpp`, with zero runtime dependencies.

## Pipeline

```text
collect (git, gh, transcripts) -> inbox/<date>.json
redact  (deterministic rules)    -> inbox/<date>.redacted.json
extract (local model, JSON)      -> candidates/<date>.json
draft   (local model, checked)   -> drafts/<section>/<slug>.md + optional SVG bar chart
```

## Included files

- `collect.ts`, `redact.ts`, `extract.ts`, `draft.ts`, `postcheck.ts`, `chart.ts`, `numbers.ts`, `pipeline.ts`, `weekly.ts`, `bench.ts`, `config.ts`, `model.ts`, `types.ts`, `bin.ts`
- `editorial.ts`, `schema.ts`, `banned-words.json` (self-contained templates, frontmatter validator, and wording rules)
- `serve.ps1`, `daily.ps1` (Windows PowerShell helpers for `llama-server` and scheduled runs)
- `sources.example.json` (copy to `sources.local.json` to override with your own repos and denylist; `sources.local.json` is gitignored)
- `style.md` (writing style guide passed to the local model)
- Unit tests: `collect.test.ts`, `postcheck.test.ts`, `redact.test.ts`

## Usage

From the repository root (requires [Bun](https://bun.sh/)):

```sh
bun test
bun run scout:day -- --date 2026-12-20 --no-model
bun run scout:day -- --date 2026-12-20
bun run scout:draft <candidate-id>
bun run scout:weekly
```

`sources.example.json` is loaded automatically when `sources.local.json` is absent. All generated folders (`inbox/`, `candidates/`, `reports/`, `weekly/`, `drafts/`) are gitignored.
