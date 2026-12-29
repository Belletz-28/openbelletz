# What happens when 32,768 fireflies cross paths?

Look at the blue stream passing in front of the snow. It travels against
the two amber streams. As their paths converge, the fireflies have more
neighbours to consider. The mountain stays the same. The cost of the scene
changes just because the lights move.

[Watch Vesper over the alpine lake](assets/vesper.mp4)

The mountain starts with three warped ridges. Blood adds seven octaves
of detail, moves sediment downhill, places trees and computes a wave field.
The browser draws a mirrored mountain and a star field over the lake. Each
streak follows a simulated velocity. Its altitude rises with a travelling
wave and the ground underneath.

## Why I put the simulation in Blood

The compelling part of Blood is the contract around a calculation. The rain
function explicitly receives a writable height field. The mesh generator can
read that field and write only its output buffer. The swarm reads the terrain
and updates its own state. Those signatures make the intended data flow visible
when adding an algorithm or reviewing a change.

I tested the language's contracts with three small compiler checks, each paired
with an accepted version. Blood rejected an attempted write through a read-only
parameter, an undeclared propagated error, and an entry point requesting Stdio
without the corresponding package grant. All three passed when the missing
declaration was corrected. The failure and Stdio tests are independent examples.

That combination is especially attractive for small simulation engines, geometry
and data-processing kernels, parsers with domain errors, and components where
host privileges should be deliberate. In Vesper I can run the exact same compact
WASM binary in Node for deterministic checks and in a browser to draw the result.
It has zero imports and weighs 12,955 bytes compressed. The first small version
also passed its initial compiler check using the bundled documentation and
signatures, a useful observation for AI-assisted work in this limited setting.

These are concrete reasons to explore Blood. I wanted to find out what they cost
when the workload grows, particularly in the neighbour search and erosion tests.
[Compiler probes and decision record](EVIDENCE.md) · [Attempt log](ATTEMPTS.md)

## How much does a neighbour cost?

I ran the same Blood module in Node without drawing the scene. Each firefly
looks in nine cells. The first run visits every candidate, the second takes
up to four from each cell. The shortcut can skip a close neighbour.

| Agents | All, median | Four per cell, median | Horizontal RMS drift |
|---:|---:|---:|---:|
| 1,024 | 0.30 ms | 0.27 ms | 0.00150 |
| 8,192 | 13.66 ms | 6.93 ms | 0.00983 |
| 16,384 | 56.17 ms | 12.50 ms | 0.01192 |
| 32,768 | 334.84 ms | 24.63 ms | 0.01235 |

At 32,768 agents the cap cut the median cost of a step by a factor of
13.6. In the last step, visits fell from 10,291,130 to 1,018,336, including
self visits. The capped p95 was 49.54 ms. The full search reached 826.38 ms at p95.
At 60 Hz the entire frame has 16.67 ms available, including rendering.

Seed 42 fixes the terrain and starting positions. Each run advances five
warm-up steps and times the next 60 at a simulation interval of 1/60 s.
Drift compares paired horizontal positions after 65 steps in world units
on a 12-unit-wide island. It says little about long-term drift. An independent
replay checks deterministic state. [Raw swarm results](metrics/stress.json)

## Three ways to erode the same mountain

All three implementations received the same terrain, 240,000 droplet starts
and the same tie-breaking rule. JavaScript uses Math.fround for intermediate
values. Clang 19.1.7 compiles C to WASM at -O3. All 148,225 heights and their
flow counts matched exactly in all 24 rounds.

| Implementation | Median | p95 | Drops / s |
|---|---:|---:|---:|
| Blood → WASM | 190.12 ms | 359.47 ms | 1,262,349 |
| C → WASM | 191.17 ms | 298.32 ms | 1,255,452 |
| JavaScript | 171.72 ms | 220.35 ms | 1,397,592 |

JavaScript had both the fastest median and the lowest p95.
The benchmark rotates execution order and excludes three warm-up rounds,
field resets and verification. These results describe one workload on a
shared host. [Raw erosion results](metrics/erosion.json)

## Where Blood fits, and what it costs

I would use Blood again for an isolated computation with several stages, a small
host interface and testable invariants. The value grows when the contract is as
important as numerical speed, including shared buffers, explicit domain errors,
and a computational core reused by more than one host.

For a simple JavaScript-only erosion loop, the direct typed-array implementation
is easier to integrate and was faster here. Blood's median elapsed time was 10.7%
longer than JavaScript's and its p95 was 359.47 ms versus 220.35 ms. The two WASM implementations
had almost identical medians, but C had the lower p95. Blood beat JavaScript in
3 of 21 timed rounds and C in 10. These are measurements of one algorithm and
one shared host.

The integration cost is tangible. The compiler, Clang and wasm-ld need a pinned,
repeatable build. The JavaScript bridge still allocates memory, passes buffer
offsets and lengths, constructs typed-array views and uploads the result to WebGL.
Any change to the exported data layout needs host-side validation. Blood 0.0.26
is early pre-alpha with no backward compatibility promised before 1.0, so I would
budget for upgrade tests and migration work before using it in a long-lived product.

The compiler also cannot catch every mistake in a simulation. The initial scene
had valid code with inward-facing geometry and needed visual corrections. The
13.6× improvement came from changing how many neighbours each agent sees, changing
its trajectory in the process. Blood runs the simulation on one CPU thread in this
lab. A GPU-first computation or a production service depending on a broad, mature
ecosystem would deserve a different toolchain evaluation.

[Decision record, compiler diagnostics and verification steps](EVIDENCE.md)

## What the camera hides

The initial page weighs 178,748 bytes when the seven files are gzipped separately at level 9, including
12,955 bytes of compressed WASM. Open **Benchmarks** for the separate
report and the JSON download. The CPU measurements ran under Node v24.22.3
on an AMD EPYC 9V74 cloud host with a two-CPU quota.

Headless Chromium with SwiftShader averaged **1.3 fps** at 1280 × 800 over
five seconds with 8,192 agents. On a separate Windows desktop with an RTX 3060
and i5-10600K, the hardware-rendered night scene reached the following median
frame cadences over three five-second trials per condition.

| Agents | All, FPS | Four per cell, FPS |
|---:|---:|---:|
| 1,024 | 164.96 | 164.96 |
| 8,192 | 79.98 | 164.16 |
| 16,384 | 19.08 | 95.97 |
| 32,768 | 4.93 | 48.59 |

The 60-second capped run at 32,768 agents measured 51.48 fps (24.3 ms p95 frame interval).
The exact search at that population remains deliberately expensive, with Pause taking as long
as 2.084 seconds to activate in the automated trials. The FPS figures include CPU simulation,
uploads and browser rendering. They describe two different machines and do not isolate GPU speed.
Later functional checks on that desktop recorded 4.1 fps in Chrome and 4.7 fps
in Edge. The protocols differ and the cause of the gap remains unresolved.
See [hardware validation](GPU-TESTS.md) for both sessions.
Physical phones remain unmeasured. The film steps through 384 frames offline.
[Software browser report](metrics/browser.json) · [Hardware measurements](metrics/gpu.json)

## X draft

Why Blood? Explicit mutation, declared failures and reviewable host access. Three paired compiler checks confirm those contracts.

One 12.7 KiB gzipped WASM in Node and the browser. JS won erosion. The search algorithm drove the 13.6× gain.

Offline clip
https://github.com/Belletz-28/openbelletz/pull/1
