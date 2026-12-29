// Audit a published run from its samples and files. No benchmarks are rerun.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { measurements } from './report.mjs'

const data = measurements()
const { stress, erosion, build, browser, probes } = data
const read = (path) => readFileSync(path)
const site = 'dist/blood-3d/'
assert.deepEqual(JSON.parse(read(site + 'benchmarks.json')), data)
const html = read('dist-wasm/vesper.html').toString()
assert.deepEqual(JSON.parse(decodeURIComponent(html.match(/data-report="([^"]+)"/)[1])), data)
const binary = read('dist-wasm/blood3d.wasm')
const sha = createHash('sha256').update(binary).digest('hex')
assert.equal(build.wasmSHA256, sha)
assert.equal(browser.wasmSHA256, sha)
assert.equal(browser.passed, true)
for (const key of ['browser-gpu', 'browser-gpu-edge']) {
  if (!data[key]) continue
  assert.equal(data[key].passed, true)
  assert.equal(data[key].wasmSHA256, sha)
  assert.doesNotMatch(data[key].renderer, /SwiftShader|llvmpipe|software/i)
}
if (data.gpu) {
  const { gpu } = data
  assert.equal(gpu.passed, true)
  assert.equal(gpu.wasmSHA256, sha)
  assert.equal(gpu.trials.length, 24)
  assert.ok(gpu.method.renderer.includes(gpu.hardware.gpu.split(',')[0].trim()))
  assert.doesNotMatch(gpu.method.renderer, /SwiftShader|llvmpipe|software/i)
  assert.equal(gpu.method.mode, 'night')
  assert.equal(gpu.method.seed, 42)
  for (const trial of gpu.trials) {
    assert.equal(trial.durationMs, 5000)
    assert.deepEqual(trial.drawingBuffer, [1280, 800])
    assert.ok(Number.isFinite(trial.pauseLatencyMs) && trial.pauseLatencyMs >= 0)
  }
  if (gpu.layoutRetest) assert.deepEqual(gpu.layoutRetest.drawingBuffer, [1688, 780])
  for (const count of [1024, 8192, 16384, 32768]) {
    for (const search of ['capped', 'all']) {
      assert.equal(gpu.trials.filter((trial) => trial.count === count && trial.search === search).length, 3)
    }
  }
  for (const trial of [...gpu.trials, ...gpu.extraTrials, gpu.soak, ...(gpu.layoutRetest ? [gpu.layoutRetest] : [])]) {
    const sorted = trial.samplesMs.toSorted((a, b) => a - b)
    const sum = sorted.reduce((total, sample) => total + sample, 0)
    assert.ok(sorted.length > 0 && sorted.every((sample) => Number.isFinite(sample) && sample > 0))
    assert.ok(sum >= trial.durationMs - 1)
    assert.equal(trial.frames, sorted.length)
    assert.ok(Math.abs(trial.fps - sorted.length * 1000 / sum) < 0.005001)
    assert.ok(Math.abs(trial.medianMs - (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2) < 0.000501)
    assert.equal(trial.p95Ms, sorted[Math.ceil(sorted.length * 0.95) - 1])
    assert.equal(trial.maxMs, sorted.at(-1))
    assert.equal(trial.renderer, gpu.method.renderer)
    assert.deepEqual(trial.errors, [])
    assert.deepEqual(trial.external, [])
  }
  assert.equal(gpu.soak.durationMs, 60000)
  assert.equal(gpu.soak.count, 32768)
  assert.equal(gpu.soak.search, 'capped')
}
if (data['v2-lighthouse']) {
  for (const profile of ['desktop', 'mobile']) {
    for (const name of ['performance', 'accessibility', 'best-practices', 'seo']) {
      const score = data['v2-lighthouse'].profiles[profile].scores[name]
      assert.ok(Number.isInteger(score) && score >= 0 && score <= 100)
    }
  }
}
assert.deepEqual(build.imports, [])
assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(binary)), [])
assert.deepEqual(read(site + 'assets/blood3d.' + sha.slice(0, 10) + '.wasm'), binary)
assert.ok(html.includes('data:application/wasm;base64,' + binary.toString('base64')))
const total = { raw: 0, gzip: 0 }
for (const [name, size] of Object.entries(build.sizes)) {
  const file =
    name === 'html'
      ? 'index.html'
      : name.endsWith('.woff2')
        ? 'fonts/' + name
        : 'assets/' + readdirSync(site + 'assets').find((f) => f.endsWith('.' + name))
  const bytes = read(site + file)
  assert.deepEqual(size, { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length })
  total.raw += size.raw
  total.gzip += size.gzip
}
assert.deepEqual(total, build.total)
assert.equal(probes.version, build.blood)
assert.deepEqual(
  probes.probes.map((p) => p.code),
  ['cannot_mutate_immutable_borrow', 'unhandled_failure', 'service_wiring'],
)
for (const { code, rejected, accepted } of probes.probes) {
  assert.ok(rejected.status > 0 && rejected.output.includes('rejected ' + code + ':'))
  assert.equal(accepted.status, 0)
}
function checkStats(m, n) {
  const sorted = m.samplesMs.toSorted((a, b) => a - b)
  assert.equal(sorted.length, n)
  assert.ok(sorted.every((x) => Number.isFinite(x) && x >= 0))
  const median = (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2
  // Samples are saved to 6 decimals, reported statistics to 3.
  assert.ok(Math.abs(median - m.medianMs) < 0.000501)
  assert.ok(Math.abs(sorted[Math.ceil(0.95 * n) - 1] - m.p95Ms) < 0.000501)
  return median
}
assert.equal(erosion.equal, true)
assert.equal(stress.seed, erosion.seed)
for (const name of ['blood', 'clang', 'js']) {
  const median = checkStats(erosion[name], 21)
  assert.equal(Math.round((1000 * erosion.count) / median), erosion[name].dropsPerSecond)
}
for (const key of ['land', 'forest', 'sea']) checkStats(stress[key], 60)
for (const count of [1024, 8192, 16384, 32768]) {
  for (const mode of ['exact', 'capped']) {
    const m = stress.agents[count + '-' + mode]
    checkStats(m, 60)
    assert.equal(m.visits.length, 60)
    assert.equal(m.visits.at(-1), m.lastCandidateVisits)
    if (mode === 'capped') assert.ok(m.visits.every((v) => v <= 36 * count))
  }
}
const fasterThan = (other) => erosion.blood.samplesMs.filter((v, i) => v < erosion[other].samplesMs[i]).length
console.log({
  sha,
  total,
  rounds: 21,
  fasterThanJS: fasterThan('js'),
  fasterThanC: fasterThan('clang'),
  searchRatio: stress.agents['32768-exact'].medianMs / stress.agents['32768-capped'].medianMs,
})
