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

## Would I use Blood again?

For this lab I would. I could keep the simulation in one WASM module and
check its interface before running it. I tried writing through a read-only
buffer, propagating an undeclared error and requesting Stdio in a sample
entry point with an empty capability list. The checker rejected all three.
Each one passed after changing a single declaration.

That comes with a pinned pre-alpha toolchain and a JavaScript host that
still manages memory views and GPU uploads. For erosion alone, I would
keep JavaScript on this host. Blood finished faster than JavaScript in
3 of 21 timed rounds and faster than C in 10. The 13.6× improvement came
from changing how many neighbours each agent sees.

[Decision record, compiler diagnostics and verification steps](EVIDENCE.md)

## What the camera hides

The initial page weighs 177,331 bytes when the seven files are gzipped separately at level 9, including
12,955 bytes of compressed WASM. Open **Benchmarks** for the separate
report and the JSON download. The CPU measurements ran under Node v24.22.3
on an AMD EPYC 9V74 cloud host with a two-CPU quota.

Headless Chromium with SwiftShader averaged **1.4 fps** at 1280 × 800 over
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
Physical phones remain unmeasured. The film steps through 384 frames offline.
[Software browser report](metrics/browser.json) · [Hardware measurements](metrics/gpu.json)

## X draft

Why Blood? Three small compiler tests caught three mistakes. JS still won the erosion test.

A 13.6× speedup at 32,768 agents came from checking fewer neighbours. Both runs used Blood.

Offline clip · 8,192 agents
https://github.com/Belletz-28/openbelletz/pull/1
