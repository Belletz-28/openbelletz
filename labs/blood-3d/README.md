# Vesper · Blood 3D

How many neighbours can a firefly afford? Grow an island, then compare two search
strategies on the same swarm. Start with **Replay** to watch the landscape form.
Use **New seed** to change it, or open `/blood-3d/?seed=42` to reproduce the terrain.

[![Night swarm over the mountain](assets/vesper.jpg)](assets/vesper.mp4)

[16-second film](assets/vesper.mp4) · [Experiment notes and X draft](STORY.md) · [Original plan](PLAN.md)

## What's running

[Blood 0.0.26](https://github.com/anomalyco/blood) compiles to a single
`wasm32-unknown-unknown` module with zero imports. It runs on one CPU thread.
JavaScript owns input, timing, buffer allocation, grid indices and WebGL commands.
GLSL shades surfaces and composites additive point sprites. No external assets or
third-party requests are needed by the site. Blood is pre-alpha. No cryptography
or TLS implementation from Blood is used here.

- **Terrain** uses seven octaves of ridged noise on a 385² grid. Each of 240,000
  droplets follows the steepest of four neighbours for up to 48 steps, moving
  sediment and depositing its remaining load. The second plane counts flow.
  A horizon sweep approximates shadows along one axis. Local curvature darkens
  creases. The mesh samples every second point, or every fourth on small screens.
- **Ocean** evaluates a dispersive spectrum and two passes of scalar radix-2
  inverse FFTs over 64² complex samples. The real component displaces the
  surface. Shallows and foam use depth. This simplified model omits wave breaking.
- **Forest** filters seeded candidates by slope, flow and elevation.
- **Swarm** uses a 64² linked grid. Agents steer in the horizontal plane with
  separation, alignment, cohesion and a rotating field. Altitude follows terrain.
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
node tools/build.mjs
node tools/erosion.mjs
node tools/stress.mjs
node tools/browser-check.mjs
node tools/standalone.mjs
SERVE_ONLY=1 node tools/browser-check.mjs
```

Serve `dist/` at the site root and visit `/blood-3d/`. The standalone export
is `dist-wasm/vesper.html`. Set `ARTICLE_URL` at build time for the journal link.
Set `CHROMIUM` to use a system binary. Run `sh tools/attempt.sh blood test`
to append a compiler command to the [attempt log](ATTEMPTS.md).

## Reproduce the film

The film uses seed 42, 8,192 agents, capped search and a fixed 1/24 s step.
It was rendered offline with a moving camera and titles. It makes no claim
about real-time frame rate. The poster is frame 318.

```sh
FILM=dist-wasm/frames node tools/browser-check.mjs
ffmpeg -framerate 24 -i dist-wasm/frames/%d.jpg -c:v libx264 -preset fast -crf 17 -movflags +faststart -pix_fmt yuv420p dist-wasm/vesper.mp4
```

The [v1 Lighthouse report](metrics/v1-lighthouse.json) applies only to the
[original island](assets/v1-day.png). V2 has no Lighthouse or physical phone results.
