# Changelog

All notable changes to `openbelletz` are documented in this file.

## [Unreleased]

### Added
- `labs/journal-scout/editorial.ts`, `labs/journal-scout/schema.ts`, and `labs/journal-scout/banned-words.json` so `journal-scout` runs standalone with zero runtime dependencies.
- `templates/indexnow/indexnow.test.ts` covering key validation, site normalization, URL extraction, sitemap parsing, and payload generation.
- Root `package.json`, `tsconfig.json`, and GitHub Actions workflow (`.github/workflows/ci.yml`) running `bun test` on pushes and pull requests to `main`.

### Changed
- `labs/journal-scout`: resolved all config, helper script, template, and output paths locally inside the module (`sources.example.json` fallback with `sources.local.json` override, local `serve.ps1`, output under gitignored `drafts/`).
- `templates/indexnow/indexnow.ts`: parameterized the target site via `INDEXNOW_SITE` / `--site` (default `https://example.com`).
- Updated root and module READMEs with standalone usage and verification commands.
- Added `drafts/` to `.gitignore`.

### Fixed
- Fixed broken imports in `labs/journal-scout/postcheck.ts` and `labs/journal-scout/draft.ts` that previously referenced private monorepo paths.
- Fixed test description typo (`frontjdoer` -> `frontmatter`) in `labs/journal-scout/postcheck.test.ts`.

## [0.1.0] - 2026-12-27

### Added
- Initial release with `labs/journal-scout` and `templates/indexnow`.
