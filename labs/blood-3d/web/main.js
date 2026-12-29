// Host for the Blood module: WebGL upload, input and the render loop.
// Geometry, camera, lighting and water are computed in ../src (Blood).
const STRIDE = 9
const CAPACITY = 2000000 // floats; checked against the module's return value

const canvas = document.getElementById('scene')
const fallback = document.getElementById('fallback')
const controls = document.getElementById('controls')
const dayButton = document.getElementById('day')
const motionButton = document.getElementById('motion')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

const state = {
  yaw: -0.23,
  pitch: 0.22,
  dist: 14.6,
  day: 1,
  targetDay: 1,
  time: 0,
  paused: reduced.matches,
  failed: false,
}

function fail(error) {
  state.failed = true
  console.error(error)
  document.getElementById('fallback-text').textContent =
    'The 3D scene could not start. It needs a browser with WebGL and WebAssembly.'
  fallback.hidden = false
  controls.hidden = true
}

// Distant scenery is a seeded matte. Repaint only when the camera or light changes.
const sky = document.querySelector('#sky')
let skyKey = ''
function backdrop(w, h, yaw, pitch, day, level, seed) {
  const key = [w, h, yaw, pitch, day, level, seed].join('/')
  if (key === skyKey) return
  skyKey = key
  sky.width = w
  sky.height = h
  const ctx = sky.getContext('2d', { willReadFrequently: true })
  const horizon = h * (0.51 - (pitch - 0.22) * 0.42 - level * 0.055)
  let bits = seed + 517
  const rand = () => (bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0) / 4294967296
  const tint = (a, b) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * day)).join(',') + ')'
  const grad = ctx.createLinearGradient(0, 0, 0, horizon)
  grad.addColorStop(0, tint([3, 9, 26], [13, 21, 49]))
  grad.addColorStop(0.45, tint([15, 31, 66], [74, 68, 113]))
  grad.addColorStop(0.8, tint([44, 74, 112], [226, 126, 126]))
  grad.addColorStop(1, tint([90, 149, 164], [255, 194, 139]))
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 1100; i++) {
    const x = (rand() * w + yaw * 64 + w * 100) % w,
      y = rand() * horizon
    ctx.fillStyle = 'rgba(225,245,255,' + rand() * (1 - y / horizon) * 0.84 + ')'
    const s = rand() * 1.7
    ctx.fillRect(x, y, s, s)
  }
  const mx = w * (0.77 + 0.07 * Math.sin(yaw)),
    my = horizon * 0.61
  const r = Math.min(w, h) * 0.049
  const halo = ctx.createRadialGradient(mx, my, 0, mx, my, 6 * r)
  halo.addColorStop(0, tint([182, 237, 251], [255, 223, 174]))
  halo.addColorStop(0.22, 'rgba(255,215,179,.32)')
  halo.addColorStop(1, 'rgba(255,184,147,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, w, horizon)
  ctx.fillStyle = tint([213, 246, 255], [255, 243, 210])
  ctx.beginPath()
  ctx.arc(mx, my, r, 0, Math.PI * 2)
  ctx.fill()
  // Parallax silhouettes and their inverted reflections.
  for (let j = 0; j < 4; j++) {
    const path = new Path2D()
    path.moveTo(0, horizon)
    for (let i = 0; i <= w; i += 2) {
      const x = i / h + yaw * (0.13 + j * 0.033) + j * 37
      let ridge = 0
      for (let f = 1; f <= 128; f *= 2)
        ridge += (Math.sin(x * f * 5.7) + 0.63 * Math.sin(x * f * 9.3 + 1.6)) / Math.pow(f, 0.84)
      const edge = Math.abs(i / w - 0.5)
      path.lineTo(i, horizon - h * (0.125 - j * 0.033 + edge * 0.065 + ridge * 0.028))
    }
    path.lineTo(w, horizon)
    path.closePath()
    ctx.fillStyle = tint([38 - j * 9, 70 - j * 13, 103 - j * 14], [164 - j * 45, 101 - j * 23, 120 - j * 22])
    ctx.fill(path)
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, horizon, w, h)
  ctx.clip()
  ctx.translate(0, horizon * 2)
  ctx.scale(1, -1)
  ctx.drawImage(sky, 0, 0)
  ctx.restore()
  const lake = ctx.createLinearGradient(0, horizon, 0, h)
  lake.addColorStop(0, 'rgba(19,48,72,.36)')
  lake.addColorStop(0.5, 'rgba(8,29,51,.84)')
  lake.addColorStop(1, '#040c1b')
  ctx.fillStyle = lake
  ctx.fillRect(0, horizon, w, h)
  for (let i = 0; i < 3600; i++) {
    const y = rand(),
      x = rand() * w
    const light = Math.abs(x - mx) < r * (0.2 + rand() * 1.8)
    ctx.fillStyle = light
      ? 'rgba(255,214,177,' + rand() * 0.32 + ')'
      : 'rgba(148,200,234,' + rand() * 0.09 + ')'
    ctx.fillRect(x, horizon + y * (h - horizon), rand() * (8 + 40 * y), 0.4 + rand())
  }
}

const VERTEX = `
attribute vec3 position, normal, color;
uniform mat4 viewProjection;
uniform vec3 lightDir, lightColor, ambient;
uniform float mode, day, clock, size, level;
varying vec3 shade, pos;
varying vec2 tangent;
void main(){
  pos = position;
  tangent=vec2(1.,0.);
  if(mode==4.){
    pos.y=2.*level-pos.y;
    pos.x+=sin(pos.y*66.+clock*2.+pos.z)*.035;
  }
  gl_Position = viewProjection * vec4(pos,1.);
  gl_PointSize = size * 14. / gl_Position.w;
  float lit = max(dot(normal,lightDir),0.);
  shade = color * (ambient + lightColor * lit);
  if(mode==1.) {
    shade = mix(vec3(.045,.12,.21),vec3(.11,.40,.48),color.g);
    shade += vec3(.55,.41,.38)*smoothstep(.085,.23,normal.x+normal.z*.45);
  }
  if(mode==3.) {
    vec4 dir=viewProjection*vec4(normal.x,0.,normal.y,0.);
    tangent=normalize((dir.xy-dir.w*gl_Position.xy/gl_Position.w)*vec2(1.,-1.)+vec2(.0001));
    float phase=fract(normal.z*3.);
    float pulse = .38+.62*pow(.5+.5*sin(clock*2.+phase*31.+pos.x),2.);
    shade = (normal.z<.33333 ? vec3(1.,.51,.17) : normal.z<.66667 ? vec3(.18,.95,1.) : vec3(1.,.76,.36))*pulse;
    gl_PointSize*=.65+.65*phase;
  }
}`
const FRAGMENT = `
precision highp float;
varying vec3 shade,pos;
varying vec2 tangent;
uniform float mode, day, level, clock;
void main(){
  vec3 c=shade;
  if(mode==3.){
    vec2 p=(gl_PointCoord-.5)*2.;
    float u=dot(tangent,p);
    float v=dot(vec2(-tangent.y,tangent.x),p);
    float core=exp(-v*v*95.-u*u*14.);
    float tail=exp(-v*v*42.-(u+.36)*(u+.36)*7.);
    float glow=exp(-dot(p,p)*5.)*.095+core*.94+tail*.30;
    gl_FragColor=vec4(c*glow*(.74-day*.25),0.);
  }else if(mode==1.){
    float edge=1.-smoothstep(4.65,5.98,max(abs(pos.x),abs(pos.z)));
    gl_FragColor=vec4(c,edge*.57);
  }else if(mode==4.){
    if(pos.y>level)discard;
    float wave=sin(pos.y*114.+sin(pos.z*7.+clock)*3.+clock);
    gl_FragColor=vec4(c*.48+vec3(.025,.073,.12)+.026*wave,.76);
  }else{
    if(mode==0. && pos.y<level-.018) discard;
    float haze=exp(-max(pos.y-level,0.)*2.7)*.29;
    if(mode==0.){
      // Fine rock strata across the cliff faces, anchored in world coordinates.
      float grain=fract(52.982*fract(dot(floor(pos.xz*360.),vec2(.06711,.00583))));
      float seams=abs(sin(29.*pos.y+pos.x*8.+pos.z*6.+1.9*sin(pos.z*4.+pos.x*3.)+grain*.42));
      c*=.81+grain*.29+.08*seams-.16*(1.-smoothstep(.0,.21,seams));
    }else if(mode==2.){
      c*=vec3(.45,.65,.8);
    }
    c=mix(c,vec3(.28,.42,.55),haze);
    gl_FragColor=vec4(c,1.);
  }
}`

// Shared vertex indices. Blood writes the nine floats at each grid point.
function indices(gl, n) {
  const data = new Uint16Array(n * n * 6)
  for (let j = 0, w = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const p = j * (n + 1) + i
      data.set([p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2], w)
      w += 6
    }
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW)
  return { buffer, count: data.length }
}
async function loadBlood(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`wasm ${response.status}`)
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {})
  const e = instance.exports
  e.__wasm_call_ctors()
  function alloc(n) {
    const ptr = e.blood_alloc(n * 4, 16)
    if (!ptr) throw Error('allocation failed')
    return [ptr, n]
  }
  return { e, field: alloc(385 * 385 * 2), mesh: alloc(CAPACITY), agents: alloc(32768 * 9 + 4096) }
}
function compile(gl, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
  return shader
}

// The published run is separate from the live profiler and remains readable
// when WebGL is unavailable. The single-file build embeds the same JSON.
const report = document.querySelector('#report')
const results = document.querySelector('#results')
const fmt = (value) => value.toLocaleString('en-US', { maximumFractionDigits: 5 })
function element(parent, tag, text) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  parent.append(node)
  return node
}
function table(labels, rows) {
  const box = element(results, 'div')
  box.className = 'scrollTable'
  box.tabIndex = 0
  const table = element(box, 'table')
  const header = element(element(table, 'thead'), 'tr')
  for (const name of labels) element(header, 'th', name).scope = 'col'
  const body = element(table, 'tbody')
  for (const row of rows) {
    const tr = element(body, 'tr')
    for (const [i, v] of row.entries()) element(tr, i ? 'td' : 'th', typeof v === 'number' ? fmt(v) : v)
  }
}
let reportURL
function showReport(data) {
  const { stress, erosion, build, browser } = data
  const gpu = data.gpu?.passed ? data.gpu : null
  const gpuBrowser = data['browser-gpu']
  const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
  const hardwareFps = gpu
    ? median(gpu.trials.filter((trial) => trial.count === 8192 && trial.search === 'capped').map((trial) => trial.fps))
    : gpuBrowser?.passed ? gpuBrowser.fps : null
  const title = (text) => element(results, 'h3', text)
  const note = (text) => element(results, 'p', text)
  const exact = stress.agents['32768-exact'],
    cap = stress.agents['32768-capped']
  results.replaceChildren()
  note(
    'Cloud CPU run · Seed ' + stress.seed + ' · ' + stress.cpu + ' · Node ' + stress.node + ' · 2 CPU quota',
  )
  const cards = element(results, 'div')
  cards.className = 'cards'
  for (const [value, name] of [
    [(exact.medianMs / cap.medianMs).toFixed(1) + '×', 'Visit cap / 32K'],
    [fmt(erosion.blood.dropsPerSecond), 'Blood drops / s'],
    hardwareFps !== null ? [hardwareFps + ' fps', 'Hardware WebGL · 8K'] : [browser.fps + ' fps', 'Software WebGL'],
  ]) {
    const card = element(cards, 'div')
    element(card, 'strong', value)
    element(card, 'small', name)
  }
  if (gpu) {
    note('Hardware WebGL figure is the median of three night-scene trials with the visit cap on the separate ' + gpu.hardware.gpu.split(',')[0] + ' desktop.')
  }
  if (gpu && gpuBrowser?.passed && data['browser-gpu-edge']?.passed) {
    note('Later functional checks on that desktop recorded ' + gpuBrowser.fps +
      ' fps in Chrome and ' + data['browser-gpu-edge'].fps +
      ' fps in Edge. These short checks used a different protocol. The large session-to-session change remains unexplained.')
  }
  title('01   Swarm scaling')
  note('The 60 Hz frame budget is 16.67 ms, including drawing. These CPU timings cover the swarm alone.')
  const chooser = element(element(results, 'label', 'Compare '), 'select')
  for (const [key, name] of [
    ['medianMs', 'Median step'],
    ['p95Ms', '95th percentile'],
    ['lastCandidateVisits', 'Final visits'],
  ]) {
    element(chooser, 'option', name).value = key
  }
  const bars = []
  const rows = []
  for (const n of [1024, 8192, 16384, 32768]) {
    const group = element(results, 'div')
    group.className = 'bars'
    element(group, 'span', fmt(n))
    for (const mode of ['exact', 'capped']) {
      const m = stress.agents[n + '-' + mode]
      const bar = element(group, 'meter')
      bars.push({ bar, metric: m, caption: element(group, 'small'), name: fmt(n) + ' ' + mode })
      rows.push([
        n,
        mode === 'exact' ? 'All' : '4 / cell',
        m.medianMs,
        m.p95Ms,
        m.lastCandidateVisits,
        m.rmsHorizontalDrift ?? '—',
      ])
    }
  }
  chooser.onchange = () => {
    const key = chooser.value
    const unit = key === 'lastCandidateVisits' ? '' : ' ms'
    const max = Math.max(...bars.map(({ metric }) => metric[key]))
    for (const { bar, metric, caption, name } of bars) {
      bar.max = max
      bar.value = metric[key]
      caption.textContent = fmt(metric[key]) + unit
      bar.setAttribute('aria-label', name + ' ' + chooser.selectedOptions[0].textContent)
    }
  }
  chooser.onchange()
  note('Ink · all candidates     /     Yellow · four per cell')
  table(['Agents', 'Search', 'Median ms', 'p95 ms', 'Visits', 'RMS drift'], rows)
  note(
    '5 warm-up steps + 60 measured at 1/60 s simulation time. Visits include self in the final step. Drift compares paired horizontal positions after 65 steps on a 12-unit island. Capping the first four visits per cell changes trajectories.',
  )
  title('02   Erosion')
  note(
    fmt(erosion.count) +
      ' droplets · Seed ' +
      erosion.seed +
      ' · ' +
      (erosion.equal ? 'All height and flow values matched.' : 'Output mismatch.'),
  )
  table(
    ['Implementation', 'Median ms', 'p95 ms', 'Drops / s'],
    [
      ['blood', 'Blood → WASM'],
      ['clang', 'C → WASM'],
      ['js', 'JavaScript'],
    ].map(([key, name]) => {
      const m = erosion[key]
      return [name, m.medianMs, m.p95Ms, m.dropsPerSecond]
    }),
  )
  note(
    erosion.compiler +
      ' · -O3 · JS Math.fround · 3 warm-ups and 21 measured rounds with rotating order. Resets and verification excluded.',
  )
  title('03   Scene kernels')
  table(
    ['Blood → WASM', 'Median ms', 'p95 ms'],
    [
      ['land', 'Terrain · 193²'],
      ['sea', 'Ocean · 64² FFT'],
      ['forest', 'Forest'],
    ].map(([key, name]) => [name, stress[key].medianMs, stress[key].p95Ms]),
  )
  note(
    'Separate calls on the eroded field. Each kernel was sampled 60 times after five warm-ups. Terrain and forest are cached between changes.',
  )
  title('04   Browser & build')
  note('Headless Chromium · 1280 × 800 · 8,192 agents · 4 per cell · 5 seconds · ' + browser.renderer)
  note(
    'Browser checks ' +
      (browser.passed ? 'passed' : 'failed') +
      '. Software rendering. Shared CPU load can affect timing.',
  )
  if (gpu) {
    title('Hardware WebGL')
    note(gpu.hardware.gpu + ' · ' + gpu.hardware.cpu + ' · Chromium ' + gpu.hardware.chrome)
    note('Night scene · 1280 × 800 · three 5-second trials per condition after 2 seconds of warm-up. Frame cadence includes CPU simulation, uploads and browser rendering. Mobile viewports were emulated on this desktop GPU.')
    table(
      ['Agents', 'Search', 'Median FPS', 'Median p95 ms'],
      [1024, 8192, 16384, 32768].flatMap((count) => ['capped', 'all'].map((search) => {
        const trials = gpu.trials.filter((trial) => trial.count === count && trial.search === search)
        return [fmt(count), search === 'capped' ? '4 per cell' : 'All', median(trials.map((t) => t.fps)), median(trials.map((t) => t.p95Ms))]
      })),
    )
    note('60-second run at 32,768 agents with the visit cap: ' + gpu.soak.fps + ' fps, p95 ' + gpu.soak.p95Ms + ' ms. No physical phone measurements.')
  } else {
    note('No completed physical GPU or phone measurements.')
  }
  const lighthouse = data['v2-lighthouse']
  if (lighthouse) {
    title('Lighthouse · V2')
    note('Local preview audits on desktop and emulated mobile; scores depend on the audit configuration. The experiment has an intentional noindex policy, which reduces its SEO score.')
    table(['Profile', 'Performance', 'Accessibility', 'Best practices', 'SEO'],
      Object.entries(lighthouse.profiles).map(([name, profile]) => [name, ...['performance', 'accessibility', 'best-practices', 'seo'].map((key) => profile.scores[key])]),
    )
  }
  note(
    build.blood +
      ' · Last build ' +
      fmt(build.buildMs) +
      ' ms, cache allowed.' + (build.reusedWasm ? ' The verified WASM was reused when packaging this preview.' : '') + ' The report is loaded separately.',
  )
  table(
    ['Initial payload', 'Bytes', 'Gzip bytes'],
    Object.entries({ ...build.sizes, total: build.total }).map(([name, s]) => [
      name.toUpperCase(),
      s.raw,
      s.gzip,
    ]),
  )
  const details = element(results, 'details')
  element(details, 'summary', 'Requests and historical v1 Lighthouse report')
  element(
    details,
    'pre',
    browser.requests.join('\n') + '\n\n' + JSON.stringify(data['v1-lighthouse'], null, 2),
  )
  const download = element(results, 'a', 'Download all measurements (JSON)')
  download.href = reportURL ??= URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
  download.download = 'vesper-benchmarks.json'
}
const lab = 'https://github.com/Belletz-28/openbelletz/blob/main/labs/blood-3d/'
function source(parent, name, url) {
  const a = element(parent, 'a', name)
  a.href = url.startsWith('https://') ? url : lab + url
  a.target = '_blank'
  a.rel = 'noopener'
}
function showWhy({ probes, build, erosion, stress }) {
  const heading = (text) => element(results, 'h3', text)
  const note = (text) => element(results, 'p', text)
  const finding = (title, text, link, url) => {
    const section = element(results, 'section')
    element(section, 'h3', title)
    element(section, 'p', text)
    source(section, link + ' →', url)
    return section
  }
  heading('Would I use Blood again?')
  note(
    'Yes for a reusable computational core with an explicit contract: which data can change, which errors can propagate, and which host services may be requested. Vesper puts these contracts next to the numerical code and reuses the same module in Node and the browser.',
  )
  heading('Where Blood offers value')
  finding(
    'Mutation boundaries you can review',
    'Rain takes a mutable height field. Terrain meshing reads it and writes an output buffer. The swarm reads the terrain and mutates its agent state. The signatures show the intended writes, and the compiler rejected a write through a read-only parameter in the paired test. This is especially useful in numerical pipelines, simulation stages and geometry processing with shared buffers.',
    'Inspect terrain functions',
    'src/terrain.blood',
  )
  finding(
    'Failures as part of the interface',
    'The TooHigh example checked only after the caller declared fails { TooHigh }. This makes a newly propagated domain failure harder to overlook when reviewing parsers, validators and multi-step workflows. The probe is independent of Vesper, whose exported WASM functions use numeric return values.',
    'Read the paired failure check',
    'tools/probes.mjs',
  )
  finding(
    'Deliberate host authority',
    'A sample main requesting Stdio was rejected with caps: [] and accepted after the manifest granted Stdio. Vesper itself has an empty capability list and a separate FFI symbol pattern. This is useful to review a small component designed around limited host access. The host runtime policy and security tests still matter.',
    'Inspect package capabilities',
    'package.blood',
  )
  const checks = finding(
    'Three paired compiler checks',
    'Each rejected example has a matching accepted case with one declaration changed. Expand the pairs to inspect the exact inputs, diagnostic codes and compiler output.',
    'Run the paired checks',
    'tools/probes.mjs',
  )
  for (const probe of probes.probes) {
    const details = element(checks, 'details')
    element(details, 'summary', probe.name)
    for (const key of ['rejected', 'accepted']) {
      const test = probe[key]
      element(
        details,
        'pre',
        [test.manifest, test.source, probes.command + ' · exit ' + test.status, test.output].join('\n\n'),
      )
    }
  }
  note(
    'These are isolated compiler examples. Vesper uses read and mut parameters and declares caps: []. The failure example is a separate fixture. A package declaration alone cannot establish sandbox security.',
  )
  finding(
    'One module, two hosts',
    'Node and the browser load the same ' +
      fmt(build.sizes.wasm.raw) +
      '-byte WASM binary (' +
      fmt(build.sizes.wasm.gzip) +
      ' bytes gzip). It declares ' +
      build.imports.length +
      ' imports. The stress test checks deterministic replay at four populations and both search budgets. A shared calculation engine can therefore be tested outside the UI and reused by another host. Other languages also target WASM.',
    'Check imports and replay',
    'tools/stress.mjs',
  )
  finding(
    'Objective feedback for assisted development',
    'The first small numeric module passed blood check on its first attempt using the bundled documentation and signatures. The later paired probes gave objective compiler feedback. This makes Blood an interesting choice for narrow AI-assisted prototypes with deterministic fixtures. Larger codebases, services and productivity gains still need evaluation.',
    'Read the development attempt log',
    'ATTEMPTS.md',
  )
  heading('When I would choose it')
  note('A portable calculation engine, staged data transformations with shared buffers, parsers with domain failures, or a small component with deliberately limited host services. In each case the explicit interface and compile-time checks matter alongside runtime performance. For a small JS-only calculation, GPU-first computation or a long-lived application that depends on a mature ecosystem, I would begin with the established platform.')
  heading('Disadvantages and tradeoffs')
  const wins = (k) => erosion.blood.samplesMs.filter((v, i) => v < erosion[k].samplesMs[i]).length
  finding(
    'Runtime speed and latency depend on the workload',
    'Erosion median in Node, seed ' +
      erosion.seed +
      ' · Blood ' +
      fmt(erosion.blood.medianMs) +
      ' ms · C/WASM ' +
      fmt(erosion.clang.medianMs) +
      ' ms · JS ' +
      fmt(erosion.js.medianMs) +
      ' ms. Blood finished faster than C in ' +
      wins('clang') +
      ' of ' +
      erosion.blood.samplesMs.length +
      ' measured rounds and faster than JS in ' +
      wins('js') +
      '. All 24 output comparisons passed, including warm-ups. Blood p95 was ' +
      fmt(erosion.blood.p95Ms) + ' ms, versus ' + fmt(erosion.js.p95Ms) +
      ' ms for JS and ' + fmt(erosion.clang.p95Ms) + ' ms for C/WASM. For this single erosion loop I would choose JS for speed and integration simplicity.',
    'Inspect the comparison',
    'tools/erosion.mjs',
  )
  finding(
    'Build and host integration effort',
    'The lab pins Blood 0.0.26 and uses Clang and wasm-ld. The browser manages linear-memory allocations, buffer offsets and lengths, typed-array views and GPU uploads. An exported data-layout change needs validation on both sides. A standalone JS erosion implementation operates directly on a typed array. We did not measure development time.',
    'See the host code',
    'web/main.js',
  )
  finding(
    'Pre-alpha compatibility and adoption risk',
    'The release describes Blood 0.0.26 as early pre-alpha with no backward compatibility before 1.0. A long-lived component would need a compiler pin, repeatable builds, upgrade tests and a migration plan. Library coverage, tooling and operations for larger production systems need their own evaluation.',
    'Read the release README',
    'https://github.com/anomalyco/blood/blob/v0.0.26/README.md',
  )
  finding(
    'Compiler checks complement runtime and visual tests',
    'The attempt log records inward-facing geometry and camera framing errors in code that compiled. Vesper also runs its numerical kernels on one CPU thread, while JavaScript and GLSL draw the scene. The compiler cannot select a correct numerical model, guarantee an approximation is suitable, or establish GPU frame time.',
    'Inspect the visual and hardware validation',
    'GPU-TESTS.md',
  )
  const exact = stress.agents['32768-exact'],
    cap = stress.agents['32768-capped']
  heading('Which part got faster?')
  note(
    'The ' +
      (exact.medianMs / cap.medianMs).toFixed(1) +
      '× ratio compares two Blood runs at 32,768 agents. Limiting visits changes the trajectories (horizontal RMS drift ' +
      cap.rmsHorizontalDrift +
      ' after 65 steps). The full swarm has no C or JavaScript baseline here. Browser FPS also includes rendering.',
  )
  source(results, 'Reproduce the evidence →', 'EVIDENCE.md')
}
let cachedReport
async function openReport(why) {
  if (!report.open) report.showModal()
  document.querySelector('#reportTitle').textContent = why ? 'Why Blood?' : 'Benchmarks'
  document.querySelector('#readWhy').setAttribute('aria-pressed', String(why))
  document.querySelector('#readBench').setAttribute('aria-pressed', String(!why))
  report.scrollTop = 0
  results.replaceChildren('Loading evidence…')
  try {
    const embedded = document.body.dataset.report
    cachedReport ??= embedded
      ? JSON.parse(decodeURIComponent(embedded))
      : await (await fetch('./benchmarks.json', { cache: 'no-store' })).json()
    results.replaceChildren()
    if (document.querySelector('#readWhy').getAttribute('aria-pressed') === 'true') showWhy(cachedReport)
    else showReport(cachedReport)
  } catch {
    cachedReport = null
    results.textContent = 'Measurements unavailable. Close and reopen to retry.'
  }
}
for (const id of ['why', 'readWhy', 'bench', 'readBench']) {
  document.getElementById(id).onclick = () => openReport(id === 'why' || id === 'readWhy')
}
async function start() {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: true })
  if (!gl) throw new Error('WebGL unavailable')
  const blood = await loadBlood(document.body.dataset.wasm)

  const program = gl.createProgram()
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)

  const attributes = ['position', 'normal', 'color'].map((name) => gl.getAttribLocation(program, name))
  const uniform = Object.fromEntries(
    ['viewProjection', 'lightDir', 'lightColor', 'ambient', 'mode', 'clock', 'day', 'size', 'level'].map(
      (n) => [n, gl.getUniformLocation(program, n)],
    ),
  )

  const { e, field, mesh, agents } = blood
  const $ = (id) => document.getElementById(id)
  const mobile = innerWidth < 700
  const stride = mobile ? 4 : 2
  const grid = indices(gl, 384 / stride),
    ocean = indices(gl, 64)
  const land = gl.createBuffer(),
    sea = gl.createBuffer()
  const trees = gl.createBuffer(),
    swarm = gl.createBuffer()
  gl.enable(gl.DEPTH_TEST)
  const params = new URLSearchParams(location.search)
  const capture = params.has('capture')
  let seed = (Number(params.get('seed') || 42) >>> 0) % 1000000
  $('count').value = mobile ? '1024' : '8192'
  let drops, treeSize, growth, resetAgents, previousDay, visits
  let frames = 0,
    stamp = 0,
    stats = {}
  function reset(replay) {
    if (!e.b3d_seed(seed, ...field)) throw Error('field size')
    drops = treeSize = 0
    growth = previousDay = -1
    state.time = 0
    state.replay = replay
    state.autoOrbit = replay
    state.day = state.targetDay = replay ? 1 : 0.9
    stamp = frames = 0
    resetAgents = true
    stats = {}
  }
  function measure(name, fn) {
    const t = performance.now()
    const value = fn()
    stats[name] = performance.now() - t
    return value
  }
  function upload(buffer, length, ptr = mesh[0]) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(e.memory.buffer, ptr, length), gl.DYNAMIC_DRAW)
    return length / STRIDE
  }
  function draw(buffer, count, mode, idx) {
    gl.uniform1f(uniform.mode, mode)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    attributes.forEach((location, i) => {
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, STRIDE * 4, i * 12)
    })
    if (idx) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx.buffer)
      gl.drawElements(gl.TRIANGLES, idx.count, gl.UNSIGNED_SHORT, 0)
    } else gl.drawArrays(mode === 3 ? gl.POINTS : gl.TRIANGLES, 0, count)
  }
  const ramp = (x) => Math.min(1, Math.max(0, x))
  function render(dt = 0) {
    const ratio = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2)
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio))
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    const t = state.time
    const age = state.replay ? t : 18
    if (state.replay) {
      state.day = state.targetDay = 1 - ramp((age - 9) / 5)
      if (state.autoOrbit) state.yaw = -0.8 + age * 0.068
      sync()
      if (age >= 16) {
        state.replay = false
        sync()
      }
    }
    const goal = 4000 * Math.floor(60 * ramp(age / 5))
    const level = (ramp((age - 4) / 3) - 1) * 0.43
    const nextGrowth = ramp((age - 6) / 3)
    const count = Number($('count').value)
    const budget = Number($('search').value)
    if (drops < goal) {
      measure('rain', () => e.b3d_rain(drops, goal - drops, ...field))
      drops = goal
      previousDay = -1
    }
    if (previousDay !== state.day) {
      upload(
        land,
        measure('land', () => e.b3d_land(stride, 0.22 + state.day * 0.41, ...field, ...mesh)),
      )
      previousDay = state.day
    }
    if (growth !== nextGrowth) {
      growth = nextGrowth
      treeSize = growth
        ? upload(
            trees,
            measure('forest', () => e.b3d_forest(seed, growth, ...field, ...mesh)),
          )
        : 0
    }
    upload(
      sea,
      measure('sea', () => e.b3d_sea(t, level, ...field, ...mesh)),
    )

    if (resetAgents || dt) {
      visits = measure('swarm', () =>
        e.b3d_swarm(seed, t, resetAgents ? -1 : dt, count, budget, ...field, ...agents),
      )
      resetAgents = false
      upload(swarm, count * 9, agents[0])
    }
    const len = e.b3d_frame(state.yaw, state.pitch, state.dist, width / height, state.day, ...mesh)
    const f = new Float32Array(e.memory.buffer, mesh[0], len)
    backdrop(width, height, state.yaw, state.pitch, state.day, level, seed)
    const startDraw = performance.now()
    gl.viewport(0, 0, width, height)
    gl.uniform1f(uniform.level, level)
    gl.uniformMatrix4fv(uniform.viewProjection, false, f.subarray(0, 16))
    gl.uniform3fv(uniform.lightDir, f.subarray(16, 19))
    gl.uniform3fv(uniform.lightColor, f.subarray(19, 22))
    gl.uniform3fv(uniform.ambient, f.subarray(22, 25))
    gl.uniform1f(uniform.day, state.day)
    gl.uniform1f(uniform.clock, t)
    gl.uniform1f(uniform.size, ratio * (mobile ? 4 : 9) * Math.pow(8192 / count, 0.26))
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    draw(land, 0, 4, grid)
    draw(sea, 0, 1, ocean)
    gl.disable(gl.BLEND)
    draw(land, 0, 0, grid)
    if (treeSize) draw(trees, treeSize, 2)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE)
    gl.depthMask(false)
    draw(swarm, Math.floor(count * ramp((age - 7) / 2)), 3)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    stats.submit = performance.now() - startDraw
    if (capture) return
    frames++
    const now = performance.now()
    if (!stamp || now - stamp > 400 || !dt || state.paused) {
      const fps = stamp && dt && !state.paused ? ((frames * 1000) / (now - stamp)).toFixed(1) : '—'
      $('stats').textContent = [
        fps + ' fps',
        visits.toLocaleString('en-US') + ' visits',
        ...['swarm', 'sea', 'land', 'rain', 'submit'].map(
          (k) => k.padEnd(7) + (stats[k] ?? 0).toFixed(2).padStart(6) + ' ms',
        ),
      ].join('\n')
      stamp = now
      frames = 0
    }
    const phase =
      age < 4
        ? 'EROSION'
        : age < 6
          ? 'TIDE'
          : age < 9
            ? 'FOREST'
            : state.day < 0.2
              ? 'NIGHT SWARM'
              : state.day < 0.7
                ? 'DUSK'
                : 'DAYLIGHT'
    $('phase').textContent = 'SEED ' + seed + '   /   ' + phase + '   /   ' + drops / 1000 + 'K DROPS'
  }
  reset(false)
  // One frame is scheduled at a time; the loop stops when nothing moves.
  let pending = 0
  let last = 0
  function request() {
    if (!pending && !state.failed) pending = requestAnimationFrame(tick)
  }
  function tick(now) {
    pending = 0
    if (report.open) return
    const dt = Math.min((now - (last || now)) / 1000, 0.05)
    last = now
    if (!state.paused) state.time += dt
    const diff = state.targetDay - state.day
    state.day =
      reduced.matches || Math.abs(diff) < 0.02
        ? state.targetDay
        : state.day + Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.4 || 0.02)
    try {
      render(state.paused ? 0 : dt)
    } catch (error) {
      fail(error)
      return
    }
    if (!state.paused || state.day !== state.targetDay) request()
    else last = 0
  }

  function orbit(dYaw, dPitch) {
    state.autoOrbit = false
    state.yaw += dYaw
    state.pitch = Math.min(1.4, Math.max(0.12, state.pitch + dPitch))
    request()
  }
  function zoom(factor) {
    state.dist = Math.min(40, Math.max(9, state.dist * factor))
    request()
  }

  const pointers = new Map()
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  })
  canvas.addEventListener('pointermove', (e) => {
    const previous = pointers.get(e.pointerId)
    if (!previous) return
    const current = { x: e.clientX, y: e.clientY }
    if (pointers.size === 1) {
      orbit(-(current.x - previous.x) * 0.008, (current.y - previous.y) * 0.006)
    } else {
      const other = [...pointers].find(([id]) => id !== e.pointerId)[1]
      const before = Math.hypot(previous.x - other.x, previous.y - other.y)
      const after = Math.hypot(current.x - other.x, current.y - other.y)
      if (before > 0 && after > 0) zoom(before / after)
    }
    pointers.set(e.pointerId, current)
  })
  for (const type of ['pointerup', 'pointercancel'])
    canvas.addEventListener(type, (e) => pointers.delete(e.pointerId))
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      zoom(Math.exp(e.deltaY * 0.001))
    },
    { passive: false },
  )

  const keys = {
    ArrowLeft: () => orbit(-0.12, 0),
    ArrowRight: () => orbit(0.12, 0),
    ArrowUp: () => orbit(0, 0.08),
    ArrowDown: () => orbit(0, -0.08),
    '+': () => zoom(0.9),
    '=': () => zoom(0.9),
    '-': () => zoom(1.1),
  }
  canvas.addEventListener('keydown', (e) => {
    const action = keys[e.key]
    if (!action || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    action()
  })

  function sync() {
    dayButton.textContent = state.targetDay ? 'Night' : 'Day'
    dayButton.setAttribute('aria-pressed', String(!state.targetDay))
    motionButton.textContent = state.paused ? 'Play' : 'Pause'
    motionButton.setAttribute('aria-pressed', String(state.paused))
  }
  dayButton.addEventListener('click', () => {
    state.replay = false
    state.targetDay = state.targetDay ? 0 : 1
    sync()
    request()
  })
  motionButton.addEventListener('click', () => {
    state.paused = !state.paused
    sync()
    request()
  })
  $('world').onclick = () => {
    seed = Math.floor(Math.random() * 1000000)
    if (location.protocol !== 'file:') history.replaceState(null, '', '?seed=' + seed)
    reset(false)
    sync()
    request()
  }
  $('replay').onclick = () => {
    reset(true)
    state.paused = false
    sync()
    request()
  }
  for (const id of ['count', 'search'])
    $(id).onchange = () => {
      resetAgents = true
      request()
    }
  if (capture)
    window.captureFrame = (t) => {
      state.paused = true
      if (t === 0) reset(true)
      state.time = t
      state.dist = 15.4 - 1.5 * Math.sin((Math.PI * t) / 16)
      render(1 / 24)
    }
  reduced.addEventListener('change', () => {
    state.paused = reduced.matches
    sync()
    request()
  })
  report.addEventListener('close', () => {
    last = stamp = frames = 0
    request()
  })
  new ResizeObserver(request).observe(canvas)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    fail(new Error('WebGL context lost'))
  })

  render()
  fallback.hidden = true
  controls.hidden = false
  sync()
  request()
}

start().catch(fail)
