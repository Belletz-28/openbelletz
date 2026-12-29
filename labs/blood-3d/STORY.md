# How many neighbours can a firefly afford?

The brightest part of Vesper is also the part where its spatial index starts to fail.
Watch the lights gather into a narrow ribbon over the mountain. As the ribbon
tightens, more agents occupy the same few cells. The grid still lets each firefly
ignore almost the entire island. It does very little to separate the thousands
of neighbours travelling alongside it.

I tested that by running the same Blood module in Node, without drawing a pixel.
Seed 42 fixes the terrain and the starting positions. Each agent looks in nine
cells. One version visits every entry. The second takes the first four from each
list. It can miss even a very close neighbour.

## What moved

| Agents | All, median | Four per cell, median | Horizontal RMS drift |
|---:|---:|---:|---:|
| 1,024 | 0.49 ms | 0.23 ms | 0.00187 |
| 8,192 | 13.47 ms | 8.39 ms | 0.01441 |
| 16,384 | 47.11 ms | 20.05 ms | 0.01775 |
| 32,768 | 233.51 ms | 20.52 ms | 0.01883 |

At 32,768 agents the cap cut the median cost of one step by a factor of 11.4.
In the last step, visits fell from 16,197,004 to 1,094,099, including self visits.
Even the capped median exceeds a 60 Hz frame budget before drawing starts.
The capped p95 was 36.55 ms. The full search reached 579.94 ms at p95.

Each run starts from the same seed, advances five warm-up steps and times the
next 60 steps at a fixed simulation interval of 1/60 s. The table measures the
swarm alone. Drift compares paired horizontal positions after all 65 steps,
in world units on a 12-unit-wide island. It says little about long-term drift.
Density changes during the run, so the timings include changes in workload.
An independent replay checks deterministic state. [Raw swarm results](metrics/stress.json)


## The part JavaScript won

For erosion, I gave all three implementations the same height field, the same
240,000 droplet starts and the same tie-breaking rule. JavaScript uses Math.fround
for intermediate values. The C build uses Clang 19.1.7 at -O3 targeting WASM.
Every height and flow sample matched exactly in all 24 rounds.

| Implementation | Median | p95 |
|---|---:|---:|
| Blood → WASM | 270.88 ms | 870.75 ms |
| C → WASM | 280.99 ms | 447.06 ms |
| JavaScript | 213.79 ms | 554.87 ms |

The benchmark rotates execution order and excludes three warm-up rounds,
field resets and verification. JavaScript had the fastest median. C had the
lowest p95. The wide tails on this shared machine make a general ranking of
languages hard to justify. [Raw erosion results](metrics/erosion.json)

## What the camera hides

The entire site weighs 19,851 bytes gzip across four files. The 12,440-byte
compressed Blood module generates the terrain, water, forest, camera, light
and swarm. WebGL draws them. Both benchmarks ran on Node v24.22.3 on an AMD
EPYC 9V74 cloud host with a two-CPU quota. The film steps through 384 frames
offline with 8,192 agents. Try the interactive version on your hardware and
compare the profiler's swarm time with the browser's frame rate.

Headless Chromium with SwiftShader averaged **2.5 fps** at 1280 × 800 over
a five-second window with 8,192 agents. This includes software rendering.
Physical GPUs and phones remain unmeasured. [Browser report](metrics/browser.json)

## X draft

I put 32,768 fireflies on a tiny island in Blood → WASM.

Full neighbour search took 234 ms/step. Four candidates per cell took 21 ms. Still over budget for 60 fps.

Node medians. The clip is an offline render with 8,192 agents.

https://github.com/Belletz-28/openbelletz/pull/1
