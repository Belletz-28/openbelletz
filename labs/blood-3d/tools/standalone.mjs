import { measurements } from './report.mjs'
// Downloadable single-file preview. Deployment still uses the hashed dist/ assets.
import { readFileSync, writeFileSync } from 'node:fs'

const webText = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
const fonts = ['bricolagegrotesque', 'geist', 'jetbrainsmono']
const licenses = fonts.map((name) => webText('web/fonts/' + name + '-OFL.txt')).join('\n')
const css = webText('web/style.css').replace(
  /\.\.\/fonts\/(\w+)\.woff2/g,
  (_, font) => 'data:font/woff2;base64,' + readFileSync('web/fonts/' + font + '.woff2').toString('base64'),
)
const html = webText('web/index.html')
  .replace('data-report=""', () => 'data-report="' + encodeURIComponent(JSON.stringify(measurements())) + '"')
  .replace(
    '<link rel="stylesheet" href="__STYLE__" />',
    () => '<style>' + css + '</style><!-- ' + licenses.replaceAll('--', '- -') + ' -->',
  )
  .replace(
    '<script type="module" src="__SCRIPT__"></script>',
    () => '<script type="module">' + webText('web/main.js') + '</script>',
  )
  .replace(
    '__WASM__',
    'data:application/wasm;base64,' + readFileSync('dist-wasm/blood3d.wasm').toString('base64'),
  )
  .replace('__ARTICLE__', 'https://buildwithbelletz.com/')
if (/__(STYLE|SCRIPT|WASM)__/.test(html)) throw Error('unresolved asset')
writeFileSync('dist-wasm/vesper.html', html)
