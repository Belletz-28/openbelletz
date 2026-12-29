import { readFileSync, writeFileSync } from 'node:fs'

export function measurements() {
  return Object.fromEntries(
    ['probes', 'stress', 'erosion', 'build', 'browser', 'v1-lighthouse'].map((key) => [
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
