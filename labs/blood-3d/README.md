# Vesper · Blood 3D

Follow three streams of light over an alpine lake, then compare two search
strategies on the same swarm. Start with **Replay** to watch the landscape form.
Use **New seed** to change it, or open `/blood-3d/?seed=42` to reproduce the terrain.

[![Three counter-flowing streams above the lake](assets/vesper.jpg)](assets/vesper.mp4)

**[Open the live lab](https://labs.buildwithbelletz.com/blood-3d/)** · [Read the article](https://buildwithbelletz.com/en/journal/lab/blood-wasm-vesper/) · [16-second film](assets/vesper.mp4) · [Experiment notes and X draft](STORY.md) · [Original plan](PLAN.md)

## Why Blood?

Blood makes the simulation's contracts explicit: which buffers can change,
which domain failures a caller may propagate, and which host services an entry
point can request. The project tests these declarations with three paired
compiler checks and runs the same compact, zero-import WASM in Node and a browser.
This is a promising fit for reusable numerical kernels, staged transformations
and AI-assisted experiments with narrow interfaces and objective tests.

Open **Why Blood?** for the concrete examples, where I would use those features,
and the tradeoffs: the pinned pre-alpha compiler, WASM host integration, observed
erosion performance, and the need for runtime and graphics validation.
[Detailed decision record and reproduction notes](EVIDENCE.md).

## Benchmarks

Open **Benchmarks** below the live profiler on desktop or mobile. The simulation pauses
while the dialog is open. Switch the chart between median step time, p95 and last-step
candidate visits. The tables include horizontal drift, droplet throughput, scene kernels,
software and hardware rendering, build time and transfer sizes. **Download all measurements** saves a
JSON snapshot with individual timings, per-step visits, tool versions and browser checks.
The first five steps of each 65-step run are warm-ups. Median averages the middle pair
for even samples. P95 uses nearest rank.

The site loads `benchmarks.json` on demand. The single-file export embeds the same data.
The build collects checked-in measurements. Run the scripts below sequentially to refresh
them on another host. The browser check republishes the combined report after testing.
The original CPU measurements ran on a cloud host with a two-CPU quota. The separate
hardware WebGL runs used a Windows desktop with an RTX 3060 and i5-10600K, also with seed 42.

## What's running

[Blood 0.0.26](https://github.com/anomalyco/blood) compiles to a single
`wasm32-unknown-unknown` module with zero imports. It runs on one CPU thread.
JavaScript owns input, timing, buffer allocation, grid indices and WebGL commands.
A seeded Canvas 2D backdrop provides the star field, distant ridges and sky reflection.
WebGL mirrors the terrain below the lake surface and adds fine strata in world space.
GLSL shades surfaces and composites additive point sprites. No external assets or
third-party requests are needed by the site. Blood is pre-alpha. No cryptography
or TLS implementation from Blood is used here.

- **Terrain** combines three asymmetric peaks, warped ridges and seven octaves
  of noise on a 385² grid. Each of 240,000
  droplets follows the steepest of four neighbours for up to 48 steps, moving
  sediment and depositing its remaining load. The second plane counts flow.
  A horizon sweep approximates shadows along one axis. Local curvature darkens
  creases. The mesh samples every second point, or every fourth on small screens.
- **Lake** evaluates a dispersive spectrum and two passes of scalar radix-2
  inverse FFTs over 64² complex samples. The real component displaces the
  surface. Shallows and foam use depth. This simplified model omits wave breaking.
- **Forest** filters seeded candidates by slope, flow and elevation.
- **Swarm** uses a 64² linked grid. Agents steer in the horizontal plane with
  separation, alignment and cohesion. Three streams follow different travelling
  waves in radius and height. The middle stream rotates against its neighbours.
  Each agent checks the terrain below it. The shader projects horizontal velocity
  to orient its short luminous streak.
  Each step reads a common state and stages velocities before integration.
  Search **All** walks nine buckets and tests the radius of every candidate.
  **4 per cell** visits up to four entries per bucket in insertion order, including
  possible self visits. This biases the sample and changes the trajectories.

The profiler shows the latest CPU wall time for each call. Land and rain only
update when needed. Submit measures draw submission, excluding buffer uploads
and GPU completion. FPS measures browser frame cadence. The live timestep is
capped at 50 ms, so overloaded devices slow down. **All** at 32,768 can stall
input. Start at 1,024 on slow hardware. Orbit by touch, mouse or arrows. Zoom
with pinch, scroll or +/−. Reduced motion starts paused.

## Build

Use Blood **0.0.26**, Clang and wasm-ld (tested with 19.1.7), Node 22+ and, for
browser checks, Playwright with Chromium. Run from this directory.

```sh
blood check
blood lint
blood test
node tools/probes.mjs
node tools/build.mjs
node tools/erosion.mjs
node tools/stress.mjs
node tools/browser-check.mjs
node tools/standalone.mjs
node tools/verify.mjs
SERVE_ONLY=1 node tools/browser-check.mjs
```

For a separate Linux offline smoke test run
`CHROMIUM=/usr/bin/chromium node tools/standalone-check.mjs --software`.
This loads the document from memory with networking disabled. The Windows
file test remains separate.

Serve `dist/` at the site root and visit `/blood-3d/`. The standalone export
is `dist-wasm/vesper.html`. Set `ARTICLE_URL` at build time for the journal link.
Set `CHROMIUM` to use a system binary. Run `sh tools/attempt.sh blood test`
to append a compiler command to the [attempt log](ATTEMPTS.md).

## Hardware validation on Windows

The [GPU test report](GPU-TESTS.md) records the hardware, 24 measured night-scene trials,
additional viewports, a 60-second run, and the landscape layout correction. With the verified
WASM already present in `dist-wasm/blood3d.wasm`, `node tools/build.mjs --reuse-wasm` packages
the site without running the compiler again. It requires the exact recorded binary digest and
preserves the original compiler timing. Use the normal build command to recompile Blood.

With Playwright, Lighthouse and a local Chrome installation available, run in PowerShell:

```powershell
$env:CHROMIUM = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:HARDWARE_GPU = '1'
node tools/browser-check.mjs
node tools/gpu-benchmark.mjs
node tools/lighthouse-check.mjs
node -e "import('./tools/report.mjs').then(m => m.publishReport())"
node tools/standalone.mjs
node tools/verify.mjs
node tools/standalone-check.mjs
```

For the Edge run, set `CHROMIUM` to its executable and `BROWSER_REPORT_SUFFIX=edge`
before executing `node tools/browser-check.mjs` with `HARDWARE_GPU=1`.

The Windows GPU benchmark records browser frame cadence with D3D11 and rejects software rendering.
It requires the NVIDIA desktop used in this experiment and `nvidia-smi`. The existing browser
check defaults to SwiftShader unless `HARDWARE_GPU=1` is set. The raw GPU results, including the
original and corrected landscape viewport, are in [metrics/gpu.json](metrics/gpu.json).

## Visual identity

Keep all presentation outside the alpine scene consistent with
[Build with Belletz](https://buildwithbelletz.com/en/). The wordmark, ink,
paper, yellow accents, square controls and type hierarchy follow that page.
Its Latin WOFF2 assets are served locally with their OFL notices in
[web/fonts](web/fonts). Bricolage Grotesque is used for display, Geist for
body text and JetBrains Mono for controls, labels and measurements. The
brand mark belongs to Build with Belletz. This lab's MIT code license does
not grant rights to the brand or replace the font licenses.

## Reproduce the film

The film uses seed 42, 8,192 agents, capped search and a fixed 1/24 s step.
It was rendered offline with a moving camera and titles. It makes no claim
about real-time frame rate. The poster is frame 267.

```sh
FILM=dist-wasm/frames node tools/browser-check.mjs
ffmpeg -framerate 24 -i dist-wasm/frames/%d.jpg -c:v libx264 -preset fast -crf 17 -movflags +faststart -pix_fmt yuv420p dist-wasm/vesper.mp4
```

The [v1 Lighthouse report](metrics/v1-lighthouse.json) applies only to the
[original island](assets/v1-day.png). [V2 Lighthouse](metrics/v2-lighthouse.json) covers the
local desktop and emulated mobile preview. Physical phone results remain unmeasured.

## Hosting and rollback

The lab is a static Cloudflare Pages project of its own, separate from the main
site: no Worker, no Functions, no zone-wide rules. Upload the contents of `dist/`
as a new deployment. Headers and redirects travel with it in `web/_headers` and
`web/_redirects`. Build with
`ARTICLE_URL=https://buildwithbelletz.com/en/journal/lab/blood-wasm-vesper/`
so that the footer's Journal link opens the article. On the custom domain the zone's HSTS setting (30 days)
replaces the one-year value in `web/_headers`.

To take it offline: detach `labs.buildwithbelletz.com` from the Pages project,
delete the `labs` CNAME, then delete the project. Nothing else needs undoing.
