import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'
const wasm = new WebAssembly.Module(readFileSync('dist-wasm/blood3d.wasm'))
assert.deepEqual(WebAssembly.Module.imports(wasm), [])
const e = new WebAssembly.Instance(wasm).exports
e.__wasm_call_ctors()
const alloc = (n) => {
  const ptr = e.blood_alloc(n * 4, 16)
  assert.ok(ptr)
  return [ptr, n]
}
const view = ([ptr, n]) => new Float32Array(e.memory.buffer, ptr, n)
const field = alloc(385 * 385 * 2),
  swarm = alloc(32768 * 9 + 4096),
  mesh = alloc(2000000)
const seed = () => assert.equal(e.b3d_seed(42, ...field), 1)
seed()
const initial = view(field).slice()
const sum = (a) => a.subarray(0, 385 * 385).reduce((s, x) => s + x, 0)
const run = (fn, n = 60) => {
  const times = []
  for (let i = -5; i < n; i++) {
    const start = performance.now()
    fn(i + 5)
    if (i >= 0) times.push(performance.now() - start)
  }
  const sorted = times.toSorted((a, b) => a - b)
  const middle = (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2
  return {
    medianMs: +middle.toFixed(3),
    p95Ms: +sorted[Math.ceil(n * 0.95) - 1].toFixed(3),
    samplesMs: times.map((ms) => +ms.toFixed(6)),
  }
}
const report = { cpu: cpus()[0].model, node: process.version, seed: 42 }
const rain = () => e.b3d_rain(0, 240000, ...field)
rain()
const eroded = view(field).slice()
assert.notDeepEqual(initial, eroded)
assert.ok(Math.abs(sum(initial) - sum(eroded)) < 0.01)
seed()
for (let i = 0; i < 240000; i += 4000) e.b3d_rain(i, 4000, ...field)
assert.deepEqual(view(field), eroded)
assert.equal(e.b3d_land(2, 1, ...field, mesh[0], 4), 0)
report.land = run(() => assert.equal(e.b3d_land(2, 1, ...field, ...mesh), 193 * 193 * 9))
report.sea = run((i) => assert.equal(e.b3d_sea(i / 60, 0, ...field, ...mesh), 4225 * 9))
report.forest = run(() => assert.ok(e.b3d_forest(42, 1, ...field, ...mesh) > 0))
report.agents = {}
const reference = new Map()
for (const budget of [0, 4])
  for (const count of [1024, 8192, 16384, 32768]) {
    const step = (i, dt) => e.b3d_swarm(42, i / 60, dt, count, budget, ...field, ...swarm)
    step(0, -1)
    let checks
    const visits = []
    const stats = run((i) => {
      checks = step(i, 1 / 60)
      if (i >= 5) visits.push(checks)
    })
    assert.ok(checks >= count && checks < count * count)
    const snapshot = view(swarm).slice(0, count * 9)
    assert.ok(snapshot.every(Number.isFinite))
    // Check direction and terrain clearance after integration, outside the timed loop.
    const spin = [0, 0, 0]
    for (let i = 0; i < count; i++) {
      const p = i * 9
      const x = snapshot[p],
        z = snapshot[p + 2]
      spin[i % 3] += x * snapshot[p + 4] - z * snapshot[p + 3]
      const coord = (v) => Math.max(0, Math.min(384, Math.trunc(Math.fround(v * 32 + 192))))
      const floor = Math.max(0, eroded[coord(z) * 385 + coord(x)])
      assert.ok(snapshot[p + 1] >= floor + 0.17999, 'swarm clears the sampled terrain')
    }
    assert.ok(spin[0] > 0 && spin[1] < 0 && spin[2] > 0, 'middle stream counter-rotates')
    step(0, -1)
    for (let i = 0; i < 65; i++) step(i, 1 / 60)
    assert.deepEqual(view(swarm).subarray(0, count * 9), snapshot)
    const key = count + (budget ? '-capped' : '-exact')
    report.agents[key] = { ...stats, lastCandidateVisits: checks, visits }
    if (!budget) reference.set(count, snapshot)
    else {
      assert.ok(checks <= 36 * count)
      const exact = reference.get(count)
      let squared = 0
      for (let i = 0; i < snapshot.length; i += 9) {
        squared += (snapshot[i] - exact[i]) ** 2 + (snapshot[i + 2] - exact[i + 2]) ** 2
      }
      report.agents[key].rmsHorizontalDrift = +Math.sqrt(squared / count).toFixed(5)
    }
  }
console.log('Swarm replay, finite state, visit bounds, terrain mass and batching verified')
writeFileSync('metrics/stress.json', JSON.stringify(report, null, 2) + '\n')
