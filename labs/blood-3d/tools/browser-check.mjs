// Serve dist/ with the headers from dist/_headers and check the demo in Chromium.
// Needs Playwright. Usage: node tools/browser-check.mjs [screenshot-dir]
import { publishReport } from './report.mjs'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const root = fileURLToPath(new URL('..', import.meta.url))
const shots = process.argv[2]
const hardware = process.env.HARDWARE_GPU === '1'
const edge = hardware && process.env.BROWSER_REPORT_SUFFIX === 'edge'
const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  wasm: 'application/wasm',
  json: 'application/json',
  woff2: 'font/woff2',
}

const rules = []
for (const line of readFileSync(`${root}dist/_headers`, 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue
  if (!line.startsWith(' ')) rules.push({ path: line.trim(), headers: [] })
  else
    rules
      .at(-1)
      .headers.push([line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()])
}
const matches = (rule, path) => (rule.endsWith('*') ? path.startsWith(rule.slice(0, -1)) : path === rule)

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  const file = `${root}dist${path.endsWith('/') ? `${path}index.html` : path}`
  if (path.includes('..') || path === '/_headers' || !existsSync(file)) return res.writeHead(404).end()
  for (const rule of rules)
    if (matches(rule.path, path)) for (const [k, v] of rule.headers) res.setHeader(k, v)
  res.setHeader('Content-Type', types[file.split('.').pop()])
  res.end(readFileSync(file))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}/blood-3d/`
if (process.env.SERVE_ONLY) {
  console.log(base)
  await new Promise(() => {})
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: hardware ? ['--enable-gpu', '--use-angle=d3d11'] : [
    '--disable-accelerated-2d-canvas',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
})

async function open(options = {}, init) {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  const log = { errors: [], requests: [] }
  page.on('console', (m) => m.type() === 'error' && log.errors.push(m.text()))
  page.on('pageerror', (e) => log.errors.push(e.message))
  page.on('request', (r) => log.requests.push(r.url()))
  if (init) await page.addInitScript(init)
  await page.goto(base, { waitUntil: 'networkidle' })
  return { context, page, log }
}
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` })
const pixels = (page) => page.locator('#scene').screenshot()

if (process.env.FILM) {
  try {
    await (await import('./film.mjs')).film(browser, base, process.env.FILM)
  } finally {
    await browser.close()
    server.close()
  }
  process.exit(0)
}
publishReport()
const results = {}
try {
  const desktop = await open({ viewport: { width: 1280, height: 800 } })
  await desktop.page.locator('#fallback').waitFor({ state: 'hidden' })
  await desktop.page.waitForTimeout(500)
  await shot(desktop.page, 'day')
  results.wasmSHA256 = await desktop.page.evaluate(async () => {
    const bytes = await (await fetch(document.body.dataset.wasm)).arrayBuffer()
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
  })
  assert.equal(results.wasmSHA256, JSON.parse(readFileSync(root + 'metrics/build.json')).wasmSHA256)
  const documentResponse = await desktop.context.request.get(base)
  assert.equal(documentResponse.status(), 200)
  assert.match(documentResponse.headers()['content-security-policy'], /wasm-unsafe-eval/)
  assert.match(documentResponse.headers()['content-security-policy'], /frame-ancestors 'none'/)
  assert.match(documentResponse.headers()['cache-control'], /no-transform/)
  assert.equal(documentResponse.headers()['x-robots-tag'], 'noindex, follow')
  const wasmPath = await desktop.page.evaluate(() => document.body.dataset.wasm)
  const wasmResponse = await desktop.context.request.get(new URL(wasmPath, base).href)
  assert.equal(wasmResponse.headers()['content-type'], 'application/wasm')
  assert.match(wasmResponse.headers()['cache-control'], /immutable/)
  results.localHeaders = true
  results.fps = await desktop.page.evaluate(
    () =>
      new Promise((resolve) => {
        let frames = 0
        const start = performance.now()
        const step = (now) =>
          now - start < 5000
            ? (frames++, requestAnimationFrame(step))
            : resolve(+(frames / ((now - start) / 1000)).toFixed(1))
        requestAnimationFrame(step)
      }),
  )
  results.renderer = await desktop.page.evaluate(() => {
    const gl = document.querySelector('#scene').getContext('webgl')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
  })
  if (hardware) {
    assert.match(results.renderer, /NVIDIA|AMD|Intel/i, 'hardware renderer required')
    assert.doesNotMatch(results.renderer, /SwiftShader|llvmpipe|software/i)
    results.chromium = browser.version()
  }
  await desktop.page.locator('#day').click()
  await desktop.page.waitForFunction(() =>
    document.querySelector('#phase').textContent.includes('NIGHT SWARM'),
  )
  await shot(desktop.page, 'night')
  await desktop.page.locator('#motion').click()
  await desktop.page.waitForTimeout(500)
  const before = await pixels(desktop.page)
  await desktop.page.locator('#scene').focus()
  for (let i = 0; i < 8; i++) await desktop.page.keyboard.press('ArrowRight')
  await desktop.page.waitForTimeout(500)
  assert.ok(!before.equals(await pixels(desktop.page)), 'keyboard orbit changes the picture')
  await shot(desktop.page, 'orbit')
  await desktop.page.click('#bench')
  await desktop.page.waitForSelector('#results table')
  if (existsSync(root + 'metrics/gpu.json')) {
    const gpu = JSON.parse(readFileSync(root + 'metrics/gpu.json', 'utf8'))
    if (gpu.passed) {
      const fps = gpu.trials.filter((trial) => trial.count === 8192 && trial.search === 'capped').map((trial) => trial.fps).sort((a, b) => a - b)
      assert.equal(await desktop.page.locator('.cards strong').last().textContent(), fps[Math.floor(fps.length / 2)] + ' fps')
    }
  }
  await shot(desktop.page, 'metrics')
  const measured = JSON.parse(readFileSync(root + 'metrics/stress.json', 'utf8'))
  for (const key of ['p95Ms', 'lastCandidateVisits', 'medianMs']) {
    await desktop.page.selectOption('#report select', key)
    const actual = await desktop.page
      .locator('meter')
      .last()
      .evaluate((bar) => bar.value)
    assert.equal(actual, measured.agents['32768-capped'][key])
  }
  await desktop.page.click('#readWhy')
  await desktop.page.waitForSelector('#results section')
  assert.ok(await desktop.page.getByRole('heading', { name: 'Where Blood offers value' }).isVisible())
  assert.ok(await desktop.page.getByRole('heading', { name: 'When I would choose it' }).isVisible())
  assert.ok(await desktop.page.getByRole('heading', { name: 'Disadvantages and tradeoffs' }).isVisible())
  assert.equal(await desktop.page.locator('#results details').count(), 3)
  await desktop.page.locator('#results summary').first().click()
  assert.match(await desktop.page.locator('#results').innerText(), /cannot_mutate_immutable_borrow/)
  await shot(desktop.page, 'why')
  await desktop.page.click('#report form button')
  assert.deepEqual(desktop.log.errors, [], 'no console or CSP errors')
  assert.ok(
    desktop.log.requests.every((u) => u.startsWith(base) || u.startsWith('data:')),
    'same-origin requests only',
  )
  assert.deepEqual(await desktop.context.cookies(), [])
  results.requests = [...new Set(desktop.log.requests.map((u) => new URL(u).pathname))]
  await desktop.context.close()

  const mobile = await open({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  })
  await mobile.page.locator('#fallback').waitFor({ state: 'hidden' })
  await mobile.page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  assert.equal(await mobile.page.locator('#motion').textContent(), 'Play')
  const still = await pixels(mobile.page)
  await mobile.page.waitForTimeout(800)
  assert.ok(still.equals(await pixels(mobile.page)), 'reduced motion keeps the scene still')
  await shot(mobile.page, 'mobile')
  const touch = await mobile.context.newCDPSession(mobile.page)
  const point = (x, y, id = 0) => ({ x, y, id })
  const dispatch = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints })
  await dispatch('touchStart', [point(195, 420)])
  await dispatch('touchMove', [point(245, 450)])
  await dispatch('touchEnd', [])
  await mobile.page.waitForTimeout(300)
  const afterOrbit = await pixels(mobile.page)
  assert.ok(!still.equals(afterOrbit), 'touch orbit changes the picture')
  await dispatch('touchStart', [point(160, 420, 0), point(230, 420, 1)])
  await dispatch('touchMove', [point(120, 420, 0), point(270, 420, 1)])
  await dispatch('touchEnd', [])
  await mobile.page.waitForTimeout(300)
  assert.ok(!afterOrbit.equals(await pixels(mobile.page)), 'pinch zoom changes the picture')
  await touch.detach()
  await mobile.page.click('#why')
  await mobile.page.waitForSelector('#results section')
  await shot(mobile.page, 'why-mobile')
  await mobile.page.click('#readBench')
  await mobile.page.waitForSelector('#results table')
  const gpuAvailable = existsSync(root + 'metrics/gpu.json') && JSON.parse(readFileSync(root + 'metrics/gpu.json', 'utf8')).passed
  const lighthouseAvailable = existsSync(root + 'metrics/v2-lighthouse.json')
  assert.equal(await mobile.page.locator('#results table').count(), 4 + Number(gpuAvailable) + Number(lighthouseAvailable))
  assert.equal(await mobile.page.locator('#results table').first().locator('tbody tr').count(), 8)
  await shot(mobile.page, 'metrics-mobile')
  const download = mobile.page.waitForEvent('download')
  await mobile.page.click('#results a')
  const path = await (await download).path()
  for (const [key, value] of Object.entries(JSON.parse(readFileSync(path, 'utf8')))) {
    assert.deepEqual(value, JSON.parse(readFileSync(root + 'metrics/' + key + '.json', 'utf8')))
  }
  await mobile.page.keyboard.press('Escape')
  await mobile.page.selectOption('#count', '8192')
  await mobile.page.selectOption('#search', '0')
  await mobile.page.click('#world')
  await mobile.page.waitForURL(/seed=/)
  await mobile.page.waitForTimeout(500)
  assert.ok(!still.equals(await pixels(mobile.page)), 'new seed changes terrain')
  await mobile.page.click('#replay')
  await mobile.page.waitForFunction(() => document.querySelector('#phase').textContent.includes('EROSION'))
  await mobile.page.click('#motion')
  assert.equal(await mobile.page.locator('#motion').textContent(), 'Play')
  assert.deepEqual(mobile.log.errors, [])

  const landscape = await open({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  })
  await landscape.page.locator('#fallback').waitFor({ state: 'hidden' })
  for (const id of ['scene', 'world', 'replay', 'motion', 'count', 'search', 'why', 'bench']) {
    const box = await landscape.page.locator('#' + id).boundingBox()
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 845 && box.y + box.height <= 391, id + ' is inside the landscape viewport')
  }
  assert.equal(await landscape.page.evaluate(() => document.documentElement.scrollHeight), 390)
  await shot(landscape.page, 'landscape')
  await landscape.page.click('#bench')
  await landscape.page.waitForSelector('#results table')
  await landscape.page.click('#report form button')
  assert.deepEqual(landscape.log.errors, [])

  const noGl = await open({}, () => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  assert.ok(await noGl.page.locator('#fallback').isVisible(), 'fallback without WebGL')
  assert.match(await noGl.page.locator('#fallback-text').textContent(), /could not start/)

  const noWasm = await open({}, () => {
    WebAssembly.instantiate = () => Promise.reject(new Error('blocked'))
  })
  assert.match(await noWasm.page.locator('#fallback-text').textContent(), /could not start/)

  const noJs = await open({ javaScriptEnabled: false })
  assert.ok(await noJs.page.locator('#fallback').isVisible(), 'fallback without JavaScript')
  const contextLoss = await open({ reducedMotion: 'reduce' })
  await contextLoss.page.locator('#fallback').waitFor({ state: 'hidden' })
  await contextLoss.page.evaluate(() => {
    const gl = document.querySelector('#scene').getContext('webgl')
    gl.getExtension('WEBGL_lose_context').loseContext()
  })
  await contextLoss.page.locator('#fallback').waitFor({ state: 'visible' })
  assert.match(await contextLoss.page.locator('#fallback-text').textContent(), /could not start/)
  results.touchOrbit = true
  results.pinchZoom = true
  results.landscapeLayout = true
  results.contextLossFallback = true
  results.passed = true
  writeFileSync(`${root}metrics/browser${hardware ? '-gpu' : ''}${edge ? '-edge' : ''}.json`, JSON.stringify(results, null, 2) + '\n')
  publishReport()
  console.log(JSON.stringify(results, null, 2))
} finally {
  await browser.close()
  server.close()
}
