# Why Blood? A decision record for Vesper

**Blood's strongest case in Vesper is a compiler-checked computational core
with an explicit contract for state changes, failures and host authority.**
Those properties matter when several algorithms share mutable simulation data,
when a module is maintained by multiple contributors or an AI agent, and when
the same computation has to run in different hosts. The following judgments
apply to Blood 0.0.26 and the experiments recorded here.

## What I would keep

| Benefit | Evidence in this project | Where it matters |
|---|---|---|
| Visible mutation boundaries | `b3d_rain` accepts `mut h`, while `b3d_land` reads `h` and writes `mut out`. The swarm reads the terrain and mutates its agent buffer. A paired probe rejected a write through a read-only parameter and accepted it with `mut`. [Terrain](src/terrain.blood) · [swarm](src/swarm.blood) · [probe 1](metrics/probes.json) | Simulations, mesh generation, image processing and numerical pipelines in which one stage owns an update and downstream stages consume the result. A reviewer can identify intended writes from the signature. |
| Explicit failure propagation | A small example propagating `TooHigh` failed checking until its caller declared `fails { TooHigh }`. Its accepted counterpart changes one declaration. [Probe 2](tools/probes.mjs) | Parsers, validators, importers and workflows with domain errors that callers must account for. The contract makes a newly propagated error visible during compilation. |
| Reviewable authority at the entry point | With `caps: []`, a sample main requesting Stdio was rejected. Granting just Stdio made checking succeed. Vesper declares an empty capability list and a separate FFI symbol pattern. [Manifest](package.blood) · [probe 3](metrics/probes.json) | Small computational or plugin components intended to receive data and produce results with deliberate host access. Reviewers have a manifest and entry-point contract to inspect. |
| Reuse across hosts | The compiled simulation is 32,141 bytes raw and 12,955 bytes at gzip level 9, with zero WASM imports. Browser and Node checks used the same module. The Node runner checks deterministic replay within the same engine. [Build](metrics/build.json) · [browser](metrics/browser-gpu.json) · [replay](tools/stress.mjs) | Shared calculation engines, web visualisations and offline verification tools that should reuse one implementation and distribute a compact artifact. |
| Compiler feedback in an assisted workflow | The initial small module passed its first `blood check` using the bundled documentation and signatures. The later six paired checks establish three specific diagnostics with positive controls. [Attempt log](ATTEMPTS.md) · [probe results](metrics/probes.json) | Experimental AI-assisted development where compiler feedback can constrain generated changes. The first-compile result describes one small numeric module and provides no productivity comparison. |

The compiler probes are three negative examples paired with positive controls.
They check declarations at compile time. Vesper uses the mutation boundary in
its implementation, while the failure example is a separate fixture and the
exported WASM functions use numeric return values. These checks complement
runtime validation and tests. The official
[package guide](https://github.com/anomalyco/blood/blob/v0.0.26/docs/guide/packages.md)
describes the scope of capability declarations, including caller-provided access.
A zero-import WASM build still depends on host code to run the application.
The probe establishes the Stdio denial and acceptance in that package. System-wide
security requires a separate evaluation. Several languages offer typed mutation,
error handling or WASM compilation. Blood's appeal here is how these explicit
declarations fit together in a single small module.

## Where I would choose Blood

| Scenario | Decision and reason |
|---|---|
| A standalone simulation or transformation kernel, shared between a browser and another host | Good fit for an experiment. The module has an auditable boundary, compact WASM artifact and an independently exercised replay path. Keep UI, rendering and platform services in the host. |
| A multi-step calculation with several read-only and writable buffers, or a pipeline with domain errors | Promising candidate. Mutation signatures and declared failure propagation help keep stage boundaries visible as the implementation evolves. Validate the full workflow and its error cases before depending on it. |
| A small component with deliberately limited host services | Worth prototyping when entry-point authority needs to be reviewed. Check all required capabilities, FFI exports and the host's runtime policy before adopting it in a security-sensitive system. |
| AI-assisted implementation of a compact, well-tested numeric core | Worth trying when compiler checks, deterministic fixtures and a narrow interface provide objective feedback. Larger ownership-heavy code, packages and services still need a separate evaluation. |
| A JavaScript-only site with a short computation, a GPU-first workload or a production service with long compatibility commitments | Start with the existing platform or a mature toolchain. The WASM bridge, pre-alpha upgrade risk and remaining integration work can exceed the benefits established by this lab. |

## What I would budget for

- **Toolchain and integration overhead.** This project pins Blood 0.0.26,
  Clang and wasm-ld. The [browser host](web/main.js) manages allocations,
  buffer offsets and lengths, typed-array views into WASM memory, GPU upload,
  input, the background and rendering. Changes to exported buffer layouts
  require checking both sides of that interface. The [JS erosion function](tools/erosion.mjs)
  operates directly on a typed array. For a web-only kernel that simplicity
  matters. Test the build, host integration and artifact digest together.
  No development-time or maintenance-cost study was performed.
- **Upgrade risk.** The [release README](https://github.com/anomalyco/blood/blob/v0.0.26/README.md)
  explicitly describes the language as early pre-alpha with no backward compatibility
  before 1.0. We tested one version. A long-lived product would need a compiler
  pin, reproducible builds, upgrade testing and a maintenance or migration plan.
  For projects relying on established libraries, deployment platforms or long-term
  compatibility guarantees, the ecosystem would need independent evaluation.
- **No established performance lead.** In [the erosion run](metrics/erosion.json)
  Blood's median was 190.122 ms, C/WASM 191.166 ms and JavaScript 171.724 ms.
  Counting corresponding timed rounds, Blood finished sooner than C in 10 of 21,
  and sooner than JS in 3 of 21. Execution order rotated. Every height and flow
  entry matched in all 24 rounds including warm-ups. A difference between two
  medians on one shared host does not establish a general language ranking.
  Blood's median elapsed time was about 10.7% longer than JavaScript's on this workload and its
  p95 was 359.47 ms versus 220.35 ms for JavaScript and 298.32 ms for C/WASM.
  The tail matters for latency-sensitive work. I would use JavaScript for this
  erosion loop if measured speed and integration effort were the only criteria.
- **A frame budget still matters.** At 32,768 agents even the capped median
  took 24.631 ms before drawing. The 13.6× ratio compares two searches in
  the same Blood binary. Limiting visits changes the paths (0.01235 horizontal
  RMS units after 65 steps). [Samples and visits](metrics/stress.json) ·
  [implementation](src/swarm.blood). The offline film cannot establish live FPS.

- **Runtime correctness and graphics still require tests.** The attempt log
  records geometry winding and camera framing errors in code that compiled.
  The Blood module runs scalar simulation on a single CPU thread. JavaScript and
  GLSL handle WebGL rendering, so a faster graphics card leaves CPU-heavy
  neighbour searches constrained by their algorithm and data layout. The
  explicit compiler contracts help review the implementation. They cannot
  select a correct numerical model, prove the quality of an approximation, or
  replace browser performance and visual tests.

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
