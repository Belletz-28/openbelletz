# journal-scout

Local agent extracted from `buildwithbelletz` that turns one day of work into a post-checked Italian journal draft (`draft: true`) using `llama.cpp`.

## Pipeline

```text
collect (git, gh, transcripts) -> inbox/<date>.json
redact  (deterministic rules)    -> inbox/<date>.redacted.json
extract (local model, JSON)      -> candidates/<date>.json
draft   (local model, checked)   -> <slug>.md + optional SVG bar chart
```

## Included files

- `collect.ts`, `redact.ts`, `extract.ts`, `draft.ts`, `postcheck.ts`, `chart.ts`, `numbers.ts`, `pipeline.ts`, `weekly.ts`, `bench.ts`, `config.ts`, `model.ts`, `types.ts`, `bin.ts`
- `serve.ps1`, `daily.ps1` (Windows PowerShell helpers for `llama-server` and scheduled runs)
- `sources.example.json` (copy to `sources.local.json` and narrow to your own repos; `sources.local.json` is gitignored)
- `style.md` (writing style guide passed to the local model)
- Unit tests: `collect.test.ts`, `postcheck.test.ts`, `redact.test.ts`

## Note

Extracted as a reference module from the private `buildwithbelletz` monorepo: `postcheck.ts` and `draft.ts` expect the host site's editorial schema (`src/lib/editorial.ts` and `src/content.config.ts`) and glossary (`translation/glossary.json`) when wired into an Astro project. Replace those imports with your own schema and wording rules to run standalone.
