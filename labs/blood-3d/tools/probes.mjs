// Paired compile checks for Blood 0.0.26. Only the stated declaration changes.
// No fixture is executed and the Vesper package stays untouched.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const version = execFileSync('blood', ['--version'], { encoding: 'utf8' }).trim()
assert.match(version, /^blood 0\.0\.26 /)
const base = 'Package { name: "probe", caps: [] }'
const cases = [
  {
    name: 'Read-only buffer',
    code: 'cannot_mutate_immutable_borrow',
    source: 'pub fn change(h: [f32]) { h[0] = 0.0 }',
    change: ['change(h:', 'change(mut h:'],
  },
  {
    name: 'Failure propagation',
    code: 'unhandled_failure',
    source: `@derive(Copy)
pub struct TooHigh { index: u32 }
fn read(i: u32) -> u32 fails { TooHigh } {
    if i > 64 { fail TooHigh { index: i } } else { i }
}
pub fn sample(i: u32) -> u32 { read(i)? }`,
    change: ['-> u32 { read', '-> u32 fails { TooHigh } { read'],
  },
  {
    name: 'Entry point capability',
    code: 'service_wiring',
    source: 'pub fn main() needs { std.sys.Stdio } { std.sys.Stdio.eprintln("hello") }',
    change: ['caps: []', 'caps: [.Stdio]'],
  },
]
const cwd = mkdtempSync(join(tmpdir(), 'vesper-probe-'))
function check(manifest, source) {
  writeFileSync(join(cwd, 'package.blood'), manifest + '\n')
  writeFileSync(join(cwd, 'src/main.blood'), source + '\n')
  const result = spawnSync('blood', ['check', '--offline', '--no-color'], { cwd, encoding: 'utf8' })
  if (result.error) throw result.error
  return {
    manifest,
    source,
    status: result.status,
    output: (result.stdout + result.stderr).trim().replaceAll(cwd, '.'),
  }
}
try {
  mkdirSync(join(cwd, 'src'))
  const probes = cases.map(({ name, code, source, change: [from, to] }) => {
    const src = 'namespace probe\n' + source
    const rejected = check(base, src)
    assert.ok(rejected.status > 0 && rejected.output.includes('rejected ' + code + ':'), rejected.output)
    const accepted = check(base.replace(from, to), src.replace(from, to))
    assert.equal(accepted.status, 0, accepted.output)
    console.log(name, code, '→ accepted')
    return { name, code, rejected, accepted }
  })
  writeFileSync(
    'metrics/probes.json',
    JSON.stringify({ version, command: 'blood check --offline --no-color', probes }, null, 2) + '\n',
  )
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
