import { measurements } from './report.mjs'
// Downloadable single-file preview. Deployment still uses the hashed dist/ assets.
import { readFileSync, writeFileSync } from 'node:fs'

const html = readFileSync('web/index.html', 'utf8')
  .replace('data-report=""', () => 'data-report="' + encodeURIComponent(JSON.stringify(measurements())) + '"')
  .replace(
    '<link rel="stylesheet" href="__STYLE__" />',
    () => '<style>' + readFileSync('web/style.css', 'utf8') + '</style>',
  )
  .replace(
    '<script type="module" src="__SCRIPT__"></script>',
    () => '<script type="module">' + readFileSync('web/main.js', 'utf8') + '</script>',
  )
  .replace(
    '__WASM__',
    'data:application/wasm;base64,' + readFileSync('dist-wasm/blood3d.wasm').toString('base64'),
  )
  .replace('__ARTICLE__', 'https://buildwithbelletz.com/')
if (/__(STYLE|SCRIPT|WASM)__/.test(html)) throw Error('unresolved asset')
writeFileSync('dist-wasm/vesper.html', html)
