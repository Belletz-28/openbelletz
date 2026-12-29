// Hardware WebGL frame-cadence benchmark. Serve the existing audited dist/ first.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { cpus, totalmem, release, arch } from 'node:os'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const { chromium } = createRequire(import.meta.url)('playwright')
const server = spawn(process.execPath, ['tools/browser-check.mjs'], {
  env: { ...process.env, SERVE_ONLY: '1' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const url = (await once(server.stdout, 'data'))[0].toString().trim()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-gpu', '--use-angle=d3d11'],
})
const gpu = execFileSync('nvidia-smi', [
  '--query-gpu=name,driver_version,memory.total', '--format=csv,noheader',
], { encoding: 'utf8' }).trim()
const build = JSON.parse(readFileSync('metrics/build.json', 'utf8'))
const layoutRetest = process.argv.includes('--layout-retest')
const results = layoutRetest ? JSON.parse(readFileSync('metrics/gpu.json', 'utf8')) : {
  recordedAt: new Date().toISOString(),
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim(),
  wasmSHA256: build.wasmSHA256,
  hardware: {
    gpu,
    cpu: cpus()[0].model,
    logicalCpus: cpus().length,
    ramBytes: totalmem(),
    os: `Windows ${release()} ${arch()}`,
    chrome: browser.version(),
    node: process.version,
  },
  method: {
    seed: 42,
    mode: 'night',
    warmupMs: 2000,
    trialMs: 5000,
    rounds: 3,
    measurement: 'requestAnimationFrame intervals (browser cadence including CPU simulation; not GPU timer queries)',
    headless: true,
    physicalMobile: false,
    renderer: null,
  },
  trials: [],
  extraTrials: [],
  soak: null,
  passed: false,
}
const target = 'metrics/gpu.json'
const save = () => writeFileSync(target, JSON.stringify(results, null, 2) + '\n')
const scenarios = [1024, 8192, 16384, 32768].flatMap((count) => [4, 0].map((search) => ({ count, search })))
const mainView = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }
function summarize(samples) {
  const sorted = samples.toSorted((a, b) => a - b)
  const medianMs = (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
  const p95Ms = sorted[Math.ceil(sorted.length * 0.95) - 1]
  const elapsedMs = samples.reduce((sum, sample) => sum + sample, 0)
  return {
    frames: samples.length,
    fps: +(samples.length * 1000 / elapsedMs).toFixed(2),
    medianMs: +medianMs.toFixed(3),
    p95Ms: +p95Ms.toFixed(3),
    maxMs: +sorted.at(-1).toFixed(3),
  }
}
async function trial({ count, search, view, duration = 5000, label, screenshot }) {
  const context = await browser.newContext(view)
  const page = await context.newPage()
  const errors = []
  const external = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith(url) && !r.url().startsWith('data:')) external.push(r.url())
  })
  try {
    await page.goto(url + '?seed=42', {waitUntil:'networkidle'})
    await page.locator('#fallback').waitFor({state:'hidden'})
    await page.selectOption('#count', String(count))
    await page.selectOption('#search', String(search))
    await page.click('#day')
    await page.waitForFunction(() => document.querySelector('#phase').textContent.includes('NIGHT SWARM'))
    await page.waitForTimeout(2000)
    const measured = await page.evaluate(async (duration) => {
      const canvas = document.querySelector('#scene')
      const gl = canvas.getContext('webgl')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      const renderer = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      const samples = await new Promise(resolve => {
        let first, previous
        const intervals = []
        function step(now) {
          if (first === undefined) first = now
          if (previous !== undefined) intervals.push(+(now-previous).toFixed(3))
          previous = now
          if (now-first >= duration) resolve(intervals)
          else requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      })
      return {
        samples,
        renderer,
        drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        glError: gl.getError(),
        contextLost: gl.isContextLost(),
        profiler: document.querySelector('#stats').textContent,
        visibility: document.visibilityState,
      }
    }, duration)
    assert.match(measured.renderer, /NVIDIA.*RTX 3060/i)
    assert.equal(measured.contextLost, false)
    assert.equal(measured.glError, 0)
    assert.equal(measured.visibility, 'visible')
    assert.ok(measured.samples.length > 0)
    assert.match(measured.profiler, /\d+(?:\.\d+)? fps/)
    const clickStart = performance.now()
    await page.click('#motion')
    const pauseLatencyMs = +(performance.now()-clickStart).toFixed(1)
    assert.equal(await page.locator('#motion').textContent(), 'Play')
    await page.waitForTimeout(300)
    if (screenshot) await page.screenshot({path:screenshot})
    assert.deepEqual(errors, [])
    assert.deepEqual(external, [])
    return {
      label,
      count,
      search: search === 4 ? 'capped' : 'all',
      viewport: view.viewport,
      drawingBuffer: measured.drawingBuffer,
      renderer: measured.renderer,
      durationMs: duration,
      ...summarize(measured.samples),
      samplesMs: measured.samples,
      profiler: measured.profiler,
      pauseLatencyMs,
      errors,
      external,
    }
  } finally {
    await context.close()
  }
}
try {
  mkdirSync('dist-wasm/gpu-screenshots', {recursive:true})
  if (layoutRetest) {
    assert.equal(results.passed, true)
    assert.equal(results.wasmSHA256, build.wasmSHA256)
    const view = {viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true}
    const previous = results.extraTrials.find((trial) => trial.label === 'mobile-landscape-emulated')
    assert.ok(previous)
    const x = await trial({count:1024,search:4,view,label:'mobile-landscape-emulated-fixed',screenshot:'dist-wasm/gpu-screenshots/mobile-landscape-fixed.png'})
    assert.deepEqual(x.drawingBuffer, [1688, 780])
    results.layoutRetest = x
    console.log(`${x.label} ${x.fps} fps p95 ${x.p95Ms} ms`)
    save()
  } else {
    for (let round = 0; round < 3; round++) {
      const order = scenarios.slice(round * 3).concat(scenarios.slice(0, round * 3))
      if (round === 1) order.reverse()
      for (const scenario of order) {
        const x = await trial({
          ...scenario,
          view: mainView,
          label: `round-${round + 1}`,
          screenshot: round === 0 ? `dist-wasm/gpu-screenshots/night-${scenario.count}-${scenario.search}.png` : undefined,
        })
        results.method.renderer = x.renderer
        results.trials.push(x)
        console.log(`${x.label} ${x.count} ${x.search} ${x.fps} fps p95 ${x.p95Ms} ms pause ${x.pauseLatencyMs} ms`)
        save()
      }
    }
    for (const [label, view, count] of [
      ['desktop-1080p', { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, 8192],
      ['mobile-portrait-emulated', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 1024],
      ['mobile-landscape-emulated', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 1024],
    ]) {
      const x = await trial({ count, search: 4, view, label, screenshot: `dist-wasm/gpu-screenshots/${label}.png` })
      results.extraTrials.push(x)
      console.log(`${x.label} ${x.fps} fps p95 ${x.p95Ms} ms`)
      save()
    }
    results.soak = await trial({
      count: 32768,
      search: 4,
      view: mainView,
      duration: 60000,
      label: 'soak-60s',
      screenshot: 'dist-wasm/gpu-screenshots/soak.png',
    })
    console.log(`soak ${results.soak.fps} fps p95 ${results.soak.p95Ms} ms`)
    results.passed = true
    save()
  }
} finally {
  await browser.close()
  server.kill()
}
