# Attempt log

Question: can an AI agent write correct Blood from the bundled skill, stdlib signatures and compiler diagnostics?

Toolchain, pinned for the whole task: `blood 0.0.26 (#9278c48e, store vintage #33f2e756)`, linux-x86_64,
Clang 18.1.3, wasm-ld. Full command output is in [ATTEMPTS.raw.log](ATTEMPTS.raw.log), local paths removed.

## Install

- `blood-lang.org` was blocked by the build machine's network, so the official installer was run from the
  repository at tag `v0.0.26` (`tools/install/install.sh --version 0.0.26`). Whether it is identical to the
  script served by the website was not checked at install time. Checked afterwards: the website's script
  differs from the tag's only by an extra upgrade hint, and 0.0.26 was still the latest release.
- The installer verifies each archive against the release's `SHA256SUMS.txt` and stops on mismatch.
  The linux-x86_64 digest in that file matches the one in the release notes (`48d85595…`).
  No cryptographic signatures were found in the installer or release notes.

## What the agent read before writing

Used to write the code: the toolchain's `share/skill/SKILL.md`, `references/language.md`, the first part of
`references/traps.md`, searches in `std.sig` and `pkg.sig`, and `blood guide ui`, `ffi`, `packages`.

Also seen, so the run is not perfectly clean: the repository's README and `SKILL.md` on `main`,
`docs/targets.md`, the install script, release notes, `pkg/ui/web/README.md` with a text search of its
JavaScript, and `bench/wasm/README.md`. No `.blood` source from the Blood repository was read.

## Compile attempts

| # | Command | Result | Compiler diagnostics | What changed before it |
|---|---|---|---|---|
| 1 | `check` | pass | none | first version of all sources |
| 2 | `test` | 3/3 pass | none | |
| 3 | `lint` | 0 findings | none | |
| 4 | `build` (wasm) | pass | none | |
| 5 | `test` | 4/4 pass | none | wall winding, terrain height, night light, new test |
| 6, 7 | `lint`, `check` | pass | none | |
| 8, 9, 10 | `test`, `lint`, `check` | pass | none | camera target |

`tools/build.mjs` also runs `blood build`; those runs all passed and are not numbered.

- Attempts to first successful compile: **1**.
- Attempts to first running WASM module: the first `build` (attempt 4).
- Attempts to a visually correct scene: one round of fixes after the first screenshot, then camera framing.

## Mistakes, and whether diagnostics helped

No compile attempt failed, so **the quality of Blood's diagnostics was not measured** by this run.

| Mistake | Found by | Diagnostics helped? |
|---|---|---|
| All four side walls wound inwards, so the near ones were culled | looking at a screenshot | No: valid code, wrong geometry. Now covered by a test. |
| A dry hollow outside the water grid | screenshot | No: design error |
| Island cut off at the bottom of the frame (two adjustments) | screenshot | No: camera values |
| Demo built at `/` instead of the requested `/blood-3d/` | re-reading the task | No: not a Blood error |

## Reading of the result

For a small, pure, single-threaded numeric module, the skill was enough for a first-try compile. This does not
show the same for code using ownership-heavy data structures, services, failures or packages: the module
uses `Vec<f32>`, a `Copy` struct, three `@export` functions and no dependencies. The syntax is close to Rust,
which probably helped.

## Vesper (v2)

Attempts 11 onward use the same Blood release with Debian Clang and wasm-ld 19.1.7.
The Linux release archive was extracted locally. The pre-existing v1 sources and
examples provided the syntax reference for v2. Attempt 13 failed when the sandbox
blocked Node spawning the compiler. Repeating the build outside that sandbox worked.
The subsequent compiler runs are in the raw log. There were no Blood diagnostic
failures to evaluate. The C reference needed the versioned wasm-ld-19 executable on PATH.

## Alpine lake

Attempts 26 onward cover the new mountain generator, counter-rotating streams
and browser host. The original CLI versions still apply. The test runner cached
two native tests on attempt 30. The separate Node checks exercise the compiled
WebAssembly directly, including trajectory replay and terrain clearance.

## Interface and compiler probes

Attempts 35 onward keep the alpine simulation unchanged. The published probe
command runs six offline compiler checks in a disposable package. Its three
expected refusals are recorded alongside three accepted controls in
[metrics/probes.json](metrics/probes.json). The wrapper exits successfully
only if the refusals match the expected codes and the controls pass.

During exploratory setup outside the project, an initial Stdio example used
`println`. After the Stdio grant, the checker reported `dot_call` for that
unavailable method. Both sides of the published pair use `eprintln`, so the
grant is the only difference. Those scratch checks are separate from the
project command log. The installed guide command rejected the permissions
of the temporary installation root, so its bundled Markdown was read directly.
