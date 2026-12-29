# Creative plan: version 2

Status: **planned, nothing below is built yet**. Version 1, the low-poly island in this folder, works and is
the baseline. It compiled on the first attempt, so it says little about Blood's limits. Version 2 should.

## Concept

*An island being born.* A diorama block starts as raw noise. Rain carves mountains and valleys while you
watch, the sea fills in, forests grow on the slopes, and the sun crosses the sky. At night the flock of
birds turns into fireflies. One button makes a new world from a new seed.

## What Blood computes

| System | Work | What it tests in Blood |
|---|---|---|
| Hydraulic erosion | hundreds of thousands of droplets on a 384² or 512² height field, run live | tight scalar loops, random access, bounds checks |
| Ocean | inverse FFT of a wave spectrum every frame, with foam where waves fold | complex arithmetic, `std.simd` |
| Terrain shadows | sweep over the height field as the sun moves, plus ambient occlusion | memory-bound passes |
| Flock | thousands of boids with a spatial grid; fireflies at night | sorting, neighbour search |
| Forest | placement from slope, height and water flow | deterministic generation |

Shaders stay in GLSL and only draw: Blood runs on the CPU, and the page should say so.

## Look

- Smooth eroded terrain with rock, grass, sand and snow; a cut-away block with visible strata and sea.
- Golden-hour light, bloom, filmic tone mapping, slight tilt-shift for a miniature feel.
- Small live counters from real timings only.

## Constraints kept from version 1

No external assets or third-party requests, same Content-Security-Policy, zero WASM imports, keyboard and
touch orbit, `prefers-reduced-motion`, a fallback message, and a lower-detail mode for phones.

## Measurements

- Per-system frame time, droplets per second, `.wasm` size.
- The erosion kernel ported to C (`clang -O3`) and JavaScript, same input and output check, published
  whichever way it goes.
- Every compile attempt logged as in [ATTEMPTS.md](ATTEMPTS.md). This time diagnostics should get exercised.

## Assets to produce

1. Interactive preview for review before any deployment.
2. A 15–20 s video for X: noise, erosion, sea, sunset, fireflies. If it is rendered frame by frame
   instead of recorded live, the post says so.
3. A still image for the journal article and its social card.

## Order of work

1. Erosion and terrain rendering. 2. Shadows and light. 3. Ocean. 4. Forest and flock.
5. Post-processing and phone mode. 6. Benchmarks, video, still image.

## Version 1 images

[Day](assets/v1-day.png) · [night](assets/v1-night.png) · [phone](assets/v1-mobile.png)
