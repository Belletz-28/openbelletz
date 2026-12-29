# Why Blood? A decision record for Vesper

**I would use Blood here to explore an explicit, compiler-checked simulation
interface.** If the only goal were the fastest implementation of the erosion
loop on the tested host, I would choose JavaScript. The rest of the simulation
has no cross-language comparison. The following judgments apply to Blood
0.0.26 and this particular lab.

## What I would keep

| Benefit in this project | Observation | Check it |
|---|---|---|
| Visible mutation boundaries | The mesh generator takes a read-only height field. Rain takes a mutable one. The compiler rejected an attempted write through a read parameter and accepted it with `mut`. | [Terrain functions](src/terrain.blood) · [probe 1](metrics/probes.json) |
| Explicit failure propagation | A small example propagating `TooHigh` failed checking until its caller declared `fails { TooHigh }`. This is a separate example. Vesper's WASM functions use numeric return values. | [Probe 2](tools/probes.mjs) · [host boundary](src/exports.blood) |
| Reviewable authority at the entry point | With `caps: []`, a sample main requesting Stdio was rejected. Granting just Stdio made checking succeed. Vesper itself declares an empty capability list and a separate FFI symbol pattern. | [Manifest](package.blood) · [probe 3](metrics/probes.json) |
| Reuse across hosts | The compiled simulation is 32,141 bytes raw and 12,955 bytes at gzip level 9. It has zero WASM imports. The browser check compares the served bytes with the local module digest. The Node runner checks deterministic replay within the same engine. | [Build](metrics/build.json) · [browser](metrics/browser.json) · [replay](tools/stress.mjs) |

The compiler probes are three negative examples paired with positive controls.
No fixture runs. They establish those specific checks, with no claim of complete
memory safety, sandboxing or exclusive language features. The official
[package guide](https://github.com/anomalyco/blood/blob/v0.0.26/docs/guide/packages.md)
describes the scope of capability declarations, including caller-provided access.
A zero-import WASM build still depends on host code to run the application.
Other toolchains can also produce WASM.

## What I would budget for

- **Build and integration work.** This project pins the compiler and uses
  Clang and wasm-ld. The [browser host](web/main.js) manages allocations,
  views into WASM memory, GPU upload, input, the background and rendering.
  The [JS erosion function](tools/erosion.mjs) operates directly on a typed array.
  No development-time or maintenance-cost study was performed.
- **Upgrade risk.** The [release README](https://github.com/anomalyco/blood/blob/v0.0.26/README.md)
  explicitly describes the language as early pre-alpha with no backward compatibility
  before 1.0. We tested one version. A future breakage is a risk, not an observed result.
- **No established performance lead.** In [the erosion run](metrics/erosion.json)
  Blood's median was 190.122 ms, C/WASM 191.166 ms and JavaScript 171.724 ms.
  Counting corresponding timed rounds, Blood finished sooner than C in 10 of 21,
  and sooner than JS in 3 of 21. Execution order rotated. Every height and flow
  entry matched in all 24 rounds including warm-ups. A difference between two
  medians on one shared host does not establish a general language ranking.
- **A frame budget still matters.** At 32,768 agents even the capped median
  took 24.631 ms before drawing. The 13.6× ratio compares two searches in
  the same Blood binary. Limiting visits changes the paths (0.01235 horizontal
  RMS units after 65 steps). [Samples and visits](metrics/stress.json) ·
  [implementation](src/swarm.blood). The offline film cannot establish live FPS.

On a Windows desktop with a confirmed NVIDIA RTX 3060 renderer, the capped
32,768-agent night scene measured 48.59 fps in the median of three trials,
and 51.48 fps over 60 seconds. The full search measured 4.93 fps. These are
browser frame-cadence measurements with a different CPU and platform from the
original Node benchmark. See the [GPU test report](GPU-TESTS.md) for all
populations, frame intervals, interaction latency and the emulated phone checks.

## Reproduce or audit

Run the [build sequence](README.md#build) from this folder. The compiler
pairs use temporary packages and record both manifests, sources, exit codes
and complete diagnostics. The browser check verifies the chart and JSON
download. The final audit checks the module, imports, file sizes, standalone and
site data, probe statuses, recorded sample counts, median and p95 calculations,
throughput and visit limits. It prints the two faster-round counts.

To check the committed timing samples without replacing them, omit
`tools/erosion.mjs` and `tools/stress.mjs` from the sequence. To repeat the
measurements, include them, keep other workloads idle and compare the resulting
JSON diff. New runs overwrite local reports. Timing values will vary. Recomputing
summaries verifies their arithmetic. An independent execution is needed to
check the experiment itself.

The CPU samples come from [the alpine revision](https://github.com/Belletz-28/openbelletz/commit/55e97453b57c60620d8522e462c3550d16747a4f).
Its browser report recorded the same module filename prefix, `92ebf866dc`.
No simulation source or timing kernel changed in the visual restyle. The current
build records the full SHA-256 digest and the browser run checks it.
