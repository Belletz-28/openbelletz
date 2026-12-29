// Lighthouse v2 audit against a local preview using the production headers.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:net'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const lighthouseModule = require.resolve('lighthouse')
const { default: lighthouse } = await import(pathToFileURL(lighthouseModule).href)
const { default: desktopConfig } = await import(pathToFileURL(resolve(dirname(lighthouseModule), 'config/desktop-config.js')).href)
const server = spawn(process.execPath, ['tools/browser-check.mjs'], {
  env: { ...process.env, SERVE_ONLY: '1' }, stdio: ['ignore', 'pipe', 'inherit'],
})
const url = (await once(server.stdout, 'data'))[0].toString().trim()
const profiles = {}
let version
async function reservePort() {
  const listener = createServer()
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve))
  const port = listener.address().port
  await new Promise(resolve => listener.close(resolve))
  return port
}
try {
  mkdirSync('dist-wasm', { recursive: true })
  for (const profile of ['desktop', 'mobile']) {
    const path = `dist-wasm/lighthouse-v2-${profile}.json`
    const port = await reservePort()
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM,
      args: ['--enable-gpu', '--use-angle=d3d11', `--remote-debugging-port=${port}`],
    })
    let report
    try {
      console.log(`Auditing ${profile} on port ${port}`)
      const result = await lighthouse(url, {
        port,
        hostname: '127.0.0.1',
        logLevel: 'error',
        output: 'json',
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
      }, profile === 'desktop' ? desktopConfig : undefined)
      if (!result) throw Error(`Lighthouse returned no ${profile} report`)
      report = result.lhr
      writeFileSync(path, result.report)
    } finally { await browser.close() }
    if (report.runtimeError) throw Error(JSON.stringify(report.runtimeError))
    version = report.lighthouseVersion
    const scores = Object.fromEntries(Object.entries(report.categories).map(([name, value]) => [name, Math.round(value.score * 100)]))
    const failed = Object.fromEntries(Object.entries(report.categories).map(([name, category]) => [name,
      category.auditRefs.map(ref => report.audits[ref.id]).filter(audit => audit.score !== null && audit.score < 1).map(audit => ({ id: audit.id, score: audit.score, title: audit.title, displayValue: audit.displayValue })),
    ]))
    const metrics = Object.fromEntries(['first-contentful-paint','largest-contentful-paint','speed-index','total-blocking-time','cumulative-layout-shift'].map(id => [id, report.audits[id].numericValue]))
    profiles[profile] = { scores, metrics, failed, config: report.configSettings, userAgent: report.userAgent, runWarnings: report.runWarnings }
    console.log(profile, scores)
    writeFileSync('metrics/v2-lighthouse.json', JSON.stringify({ lighthouseVersion: version, recordedAt: new Date().toISOString(), localPreview: true, physicalMobile: false, profiles }, null, 2) + '\n')
  }
} finally { server.kill() }
