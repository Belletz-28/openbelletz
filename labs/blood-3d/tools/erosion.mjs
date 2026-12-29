import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
const N = 385,
  area = N * N,
  count = 240000
const f = Math.fround
function rain(h) {
  for (let k = 0; k < count; k++) {
    let hash = (Math.imul(k, 374761393) + 17 * 668265263) >>> 0
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
    hash ^= hash >>> 16
    let p = Math.trunc(f(((hash & 65535) / 65536) * area))
    let load = 0
    for (let step = 0; step < 48; step++) {
      if (p < N || p >= area - N || p % N === 0 || p % N === N - 1) break
      let q = p - 1
      if (h[p + 1] < h[q]) q = p + 1
      if (h[p - N] < h[q]) q = p - N
      if (h[p + N] < h[q]) q = p + N
      const drop = f(h[p] - h[q])
      if (drop <= 0) break
      const delta = f(f(f(drop * f(0.8)) - load) * f(0.36))
      h[p] -= delta
      load = f(load + delta)
      h[p + area]++
      p = q
    }
    h[p] += load
  }
}
execFileSync('clang', [
  '--target=wasm32',
  '-O3',
  '-ffp-contract=off',
  '-nostdlib',
  '-Wl,--no-entry,--export=rain,--export=__heap_base',
  'tools/rain.c',
  '-o',
  'dist-wasm/rain.wasm',
])
function load(file) {
  return new WebAssembly.Instance(new WebAssembly.Module(readFileSync('dist-wasm/' + file + '.wasm'))).exports
}
const c = load('rain'),
  b = load('blood3d')
b.__wasm_call_ctors()
const bp = b.blood_alloc(area * 8, 16)
b.b3d_seed(42, bp, area * 2)
const blood = new Float32Array(b.memory.buffer, bp, area * 2)
const seed = blood.slice()
c.memory.grow(Math.ceil(seed.byteLength / 65536))
const ref = new Float32Array(c.memory.buffer, c.__heap_base.value, area * 2)
const js = seed.slice()
const cases = [
  ['blood', blood, () => b.b3d_rain(0, count, bp, area * 2)],
  ['clang', ref, () => c.rain(c.__heap_base.value, count)],
  ['js', js, () => rain(js)],
]
const samples = { blood: [], clang: [], js: [] }
for (let round = 0; round < 24; round++) {
  for (const [name, field, fn] of cases) {
    field.set(seed)
    const start = performance.now()
    fn()
    const ms = performance.now() - start
    if (round >= 3) samples[name].push(ms)
  }
  for (const field of [ref, js]) {
    const mismatch = field.findIndex((v, i) => !Object.is(v, blood[i]))
    assert.equal(mismatch, -1, 'different height or flow at ' + mismatch)
  }
  cases.push(cases.shift())
}
const report = {
  cpu: cpus()[0].model,
  node: process.version,
  compiler: execFileSync('clang', ['--version'], { encoding: 'utf8' }).split('\n')[0],
  count,
  seed: 42,
  equal: true,
}
for (const [name, a] of Object.entries(samples)) {
  const samplesMs = a.map((ms) => +ms.toFixed(6))
  a.sort((x, y) => x - y)
  report[name] = {
    samplesMs,
    medianMs: +a[10].toFixed(3),
    p95Ms: +a[19].toFixed(3),
    dropsPerSecond: Math.round((count * 1000) / a[10]),
  }
}
console.log('All 24 rounds matched')
writeFileSync('metrics/erosion.json', JSON.stringify(report, null, 2) + '\n')
