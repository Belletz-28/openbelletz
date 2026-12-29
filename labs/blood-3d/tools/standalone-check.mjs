// Validate the single-file preview with HTTP networking disabled.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { measurements } from './report.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, offline: true })
  const page = await context.newPage()
  const errors = [], http = []
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => /^https?:/.test(r.url()) && http.push(r.url()))
  await page.goto(pathToFileURL(resolve('dist-wasm/vesper.html')).href)
  await page.locator('#fallback').waitFor({ state: 'hidden' })
  const renderer = await page.evaluate(() => {
    const gl = document.querySelector('#scene').getContext('webgl')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
  })
  assert.match(renderer, /NVIDIA|AMD|Intel/i)
  assert.doesNotMatch(renderer, /SwiftShader|llvmpipe|software/i)
  await page.selectOption('#count', '32768')
  await page.click('#motion')
  assert.equal(await page.locator('#motion').textContent(), 'Play')
  await page.click('#world')
  await page.waitForFunction(() => !document.querySelector('#phase').textContent.includes('SEED 42 '))
  await page.click('#bench')
  await page.waitForSelector('#results table')
  const download = page.waitForEvent('download')
  await page.locator('#results a[download]').click()
  const file = await (await download).path()
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), measurements())
  await page.click('#readWhy')
  await page.waitForSelector('#results details')
  await page.click('#report form button')
  assert.deepEqual(errors, [])
  assert.deepEqual(http, [])
  const result = {
    passed: true,
    browser: browser.version(),
    renderer,
    offline: true,
    htmlSHA256: createHash('sha256').update(readFileSync('dist-wasm/vesper.html')).digest('hex'),
    wasmSHA256: measurements().build.wasmSHA256,
    requests: http,
    errors,
  }
  writeFileSync('metrics/standalone-check.json', JSON.stringify(result, null, 2) + '\n')
  console.log(result)
} finally { await browser.close() }
