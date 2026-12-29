import { publishReport } from './report.mjs'
// Build the static site into dist/. Needs the pinned `blood` and wasm-ld on PATH.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = fileURLToPath(new URL('..', import.meta.url))
const PINNED = '0.0.26'
const reuseWasm = process.argv.includes('--reuse-wasm')
const previous = reuseWasm ? JSON.parse(readFileSync(root + 'metrics/build.json', 'utf8')) : null
const version = previous?.blood ?? execFileSync('blood', ['--version'], { encoding: 'utf8' }).trim()
if (!version.startsWith(`blood ${PINNED} `)) throw new Error(`need blood ${PINNED}, found: ${version}`)

const article = process.env.ARTICLE_URL ?? 'https://buildwithbelletz.com/'
const started = performance.now()
mkdirSync(`${root}dist-wasm`, { recursive: true })
if (reuseWasm) {
  const digest = createHash('sha256').update(readFileSync(root + 'dist-wasm/blood3d.wasm')).digest('hex')
  if (digest !== previous.wasmSHA256) throw new Error('Existing WASM does not match the recorded compiler build')
} else {
  execFileSync(
    'blood',
    [
      'build',
      'blood3d',
      '--target',
      'wasm32-unknown-unknown',
      '--emit',
      'cdylib',
      '-o',
      'dist-wasm/blood3d.wasm',
    ],
    { cwd: root, stdio: 'inherit' },
  )
}
const buildMs = previous?.buildMs ?? Math.round(performance.now() - started)

rmSync(`${root}dist`, { recursive: true, force: true })
// The demo lives under /blood-3d/; _headers, _redirects and 404.html stay at the site root.
mkdirSync(`${root}dist/blood-3d/assets`, { recursive: true })
const sizes = {}
const size = (name, data) => {
  sizes[name] = { raw: data.length, gzip: gzipSync(data, { level: 9 }).length }
}
const webText = (path) => readFileSync(root + path, 'utf8').replaceAll('\r\n', '\n')
const hashed = (source, base, ext) => {
  const data = ext === 'wasm' ? readFileSync(root + source) : Buffer.from(webText(source))
  const path = `/blood-3d/assets/${base}.${createHash('sha256').update(data).digest('hex').slice(0, 10)}.${ext}`
  writeFileSync(`${root}dist${path}`, data)
  size(ext, data)
  return path
}
cpSync(root + 'web/fonts', root + 'dist/blood-3d/fonts', { recursive: true })
for (const font of ['bricolage', 'geist', 'jetbrains'])
  size(font + '.woff2', readFileSync(root + 'web/fonts/' + font + '.woff2'))
const html = webText('web/index.html')
  .replace('__STYLE__', hashed('web/style.css', 'style', 'css'))
  .replace('__SCRIPT__', hashed('web/main.js', 'main', 'js'))
  .replace('__WASM__', hashed('dist-wasm/blood3d.wasm', 'blood3d', 'wasm'))
  .replace('__ARTICLE__', article)
writeFileSync(`${root}dist/blood-3d/index.html`, html)
size('html', Buffer.from(html))
writeFileSync(
  root + 'dist/404.html',
  webText('web/404.html').replace('__STYLE__', html.match(/href="([^"]+\.css)"/)[1]),
)
cpSync(`${root}web/_headers`, `${root}dist/_headers`)
cpSync(`${root}web/_redirects`, `${root}dist/_redirects`)

const total = Object.values(sizes).reduce((t, s) => ({ raw: t.raw + s.raw, gzip: t.gzip + s.gzip }), {
  raw: 0,
  gzip: 0,
})
const binary = readFileSync(root + 'dist-wasm/blood3d.wasm')
const imports = WebAssembly.Module.imports(new WebAssembly.Module(binary))
if (imports.length) throw Error('Vesper requires a zero-import module')
const report = {
  imports,
  wasmSHA256: createHash('sha256').update(binary).digest('hex'),
  blood: version,
  buildMs,
  ...(reuseWasm ? { reusedWasm: true } : {}),
  sizes,
  total,
}
mkdirSync(`${root}metrics`, { recursive: true })
writeFileSync(`${root}metrics/build.json`, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report))
publishReport()
