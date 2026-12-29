import { existsSync, readFileSync, writeFileSync } from 'node:fs'

export function measurements() {
  const required = ['probes', 'stress', 'erosion', 'build', 'browser', 'v1-lighthouse']
  const optional = ['browser-gpu', 'browser-gpu-edge', 'gpu', 'v2-lighthouse'].filter(
    (key) => existsSync(new URL('../metrics/' + key + '.json', import.meta.url)),
  )
  return Object.fromEntries(
    [...required, ...optional].map((key) => [
      key,
      JSON.parse(readFileSync(new URL('../metrics/' + key + '.json', import.meta.url), 'utf8')),
    ]),
  )
}

export function publishReport() {
  writeFileSync(
    new URL('../dist/blood-3d/benchmarks.json', import.meta.url),
    JSON.stringify(measurements(), null, 2),
  )
}
