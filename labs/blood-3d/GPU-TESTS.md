# Hardware validation — Vesper

Local test session, 29 December 2026. Source revision under test:
`2ee38d48ccda42e607aa11cb9979ea6358098252` (PR #1). The browser report and the
standalone preview identify the same 32,141-byte zero-import WASM binary,
SHA-256 `92ebf866dcf4a73791959ee22a5f353b1f81572f41590a2859a3f0bf22009fb2`.
The original compiler and cloud CPU results are preserved. The local binary
was recovered from the reviewed standalone HTML and checked against the
recorded digest before packaging. The Blood compiler was not rerun here.

## Hardware and method

- NVIDIA GeForce RTX 3060, 12,288 MiB, driver 621.24.
- Intel Core i5-10600K @ 4.10 GHz, 12 logical CPUs, approximately 16 GB RAM.
- Windows x64 build 26300, Chrome 159.0.8154.113, Node 26.12.1.
- WebGL renderer: ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504)
  Direct3D11 vs_5_0 ps_5_0, D3D11).
- Seed 42, night scene with a fixed camera, 1280 × 800 CSS and drawing-buffer pixels,
  2 seconds of warm-up and 5 seconds of measured requestAnimationFrame
  intervals. Three executions per condition with rotated/reversed order.
  The table reports the median of the three run-level FPS and p95 values.
- Pause latency is measured end-to-end from the Playwright click call to its
  completion. It includes automation overhead and waiting for the UI thread.

Frame cadence includes CPU simulation, JavaScript, uploads and rendering.
The 165 fps ceiling observed on this host does not establish a hardware
maximum. These measurements do not isolate GPU execution time or compare the
speed of graphics cards independently from the CPU and browser.

## Desktop matrix

| Agents | Search | Median FPS | Median p95 frame interval | Worst Pause click |
|---:|:---|---:|---:|---:|
| 1,024 | 4 per cell | 164.96 | 6.2 ms | 32.4 ms |
| 1,024 | All | 164.96 | 6.2 ms | 29.1 ms |
| 8,192 | 4 per cell | 164.16 | 6.2 ms | 49.9 ms |
| 8,192 | All | 79.98 | 18.2 ms | 134.1 ms |
| 16,384 | 4 per cell | 95.97 | 12.2 ms | 113.0 ms |
| 16,384 | All | 19.08 | 60.6 ms | 542.8 ms |
| 32,768 | 4 per cell | 48.59 | 24.3 ms | 209.9 ms |
| 32,768 | All | 4.93 | 206.3 ms | 2,084.0 ms |

All 24 runs completed, returned zero WebGL errors, retained their contexts,
and passed the Pause and same-origin checks. At the maximum population, the
uncapped mode remained expensive. The default capped strategy was retained.

## Extra viewports and stability

| Profile | Population | FPS | p95 | Drawing buffer |
|:---|---:|---:|---:|:---|
| Desktop 1920 × 1080 | 8,192 capped | 164.96 | 6.2 ms | 1920 × 1080 |
| Phone portrait, emulated 390 × 844 | 1,024 capped | 164.96 | 6.2 ms | 585 × 1266 |
| Phone landscape, emulated 844 × 390, corrected | 1,024 capped | 164.96 | 6.2 ms | 1688 × 780 |
| 60-second run, 1280 × 800 | 32,768 capped | 51.48 | 24.3 ms | 1280 × 800 |

Initial landscape testing exposed a 570 px minimum scene height. Focusing
controls scrolled the header and upper scene out of view. A short-landscape
media query removed that height constraint and the layout was retested.
The first attempt and the corrected run are both preserved in the raw data.

The phone profiles are Chromium viewport and touch emulation using the
RTX 3060. Physical handset performance remains unmeasured.

[Raw frame samples, renderer, host, pause latency and stability](metrics/gpu.json)

A later editorial-only repackaging session produced a much lower frame cadence
in the short browser functional checks (4.1 fps in Chrome and 4.7 fps in Edge
on the final repeat).
The original unmodified standalone HTML also measured about 4.1 fps when reopened
in Chrome in the same session using the D3D11 launch flags. The cause was not
isolated. The recorded 24-trial matrix remains the controlled performance result,
and the interface displays its 8,192-agent capped median, 164.16 fps. The short
functional checks establish interactions and artifact integrity and are reported
separately. Frame cadence can differ between sessions on the same host.

## Lighthouse V2, local preview

Lighthouse 13.9.0, hardware-accelerated Chrome, default simulated throttling
for each profile. The original hardware-validation build and the later editorial
repackaging recorded these local audits:

| Profile | Performance | Accessibility | Best practices | SEO | TBT | CLS |
|:---|---:|---:|---:|---:|---:|---:|
| Desktop, original validation | 79 | 100 | 100 | 60 | 484 ms | 0.0065 |
| Mobile, original emulation | 74 | 100 | 100 | 60 | 1,517 ms | 0.0000 |
| Desktop, editorial retest | 63 | 100 | 100 | 60 | 1,180 ms | 0.0065 |
| Mobile, editorial retest | 68 | 100 | 100 | 60 | 9,257 ms | 0.0123 |

The SEO score reflects the explicit preview `noindex, follow` policy. The
performance score is limited by main-thread work during startup and animation,
especially under the simulated mobile CPU conditions. The local HTTP audit
does not establish the public network's performance or physical phone behavior.
The original Lighthouse JSON is preserved in local commit `7998b45`. The later
audit reflects the different runtime conditions observed in that test session.
[Lighthouse results and failing audits](metrics/v2-lighthouse.json)

## Browser and artifact checks

The final package passed the extended browser suite with hardware acceleration
on Chrome 159.0.8154.113 and Edge 159.0.4402.78. Day/night and orbit, reduced
motion, touch dragging and pinch zoom, seed generation, replay, all report
tables and JSON download, local headers, same-origin requests, no cookies,
WebGL context-loss fallback, missing WebGL/WASM/JavaScript fallbacks, and
landscape geometry were checked. The standalone preview loaded with HTTP
networking disabled and its downloaded measurements matched the on-disk reports.
All 67 existing Bun tests also passed. No deployment took place.

[Chrome browser check](metrics/browser-gpu.json) · [Edge browser check](metrics/browser-gpu-edge.json) ·
[Offline HTML check and digest](metrics/standalone-check.json)

## Release packaging

The Windows results above describe their recorded builds. The release candidate
adds the later Chrome and Edge cadence figures to the panel, points source links
at main, and normalizes standalone text to LF. Its HTML differs from the Windows
preview. The [Windows digest](metrics/standalone-check.json) identifies that
historical preview only. The [software check](metrics/standalone-software.json)
identifies the release HTML, tested from memory with networking disabled. Both
use the same simulation WASM. The newer browser check uses SwiftShader and
does not repeat the hardware matrix.

## Reproduction

Follow the Windows commands in [README.md](README.md#hardware-validation-on-windows).
The benchmark preserves the original CPU-only data and records the browser's
actual WebGL renderer. The original software test remains in
[metrics/browser.json](metrics/browser.json). The independent byte- and
sample-level audit is `node tools/verify.mjs`.
