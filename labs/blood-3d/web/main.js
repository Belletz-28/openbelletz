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
  yaw: -0.66,
  pitch: 0.59,
  dist: 25,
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

const VERTEX = `
attribute vec3 position, normal, color;
uniform mat4 viewProjection;
uniform vec3 lightDir, lightColor, ambient;
uniform float mode, day, clock, size;
varying vec3 shade, pos;
void main(){
  pos = position;
  gl_Position = viewProjection * vec4(pos,1.);
  gl_PointSize = size * (0.65 + normal.z) * 22. / gl_Position.w;
  float lit = max(dot(normal,lightDir),0.);
  shade = color * (ambient + lightColor * lit);
  if(mode==1.) {
    shade = color * (.36 + day*.56 + normal.x*.6);
    shade += vec3(1.,.88,.56)*smoothstep(.18,.37,normal.x+normal.z*.45);
  }
  if(mode==3.) {
    float pulse = .68+.32*sin(clock*3.+normal.z*83.);
    shade = mix(vec3(.24,1.,.92),vec3(1.,.51,.13),smoothstep(.38,.57,normal.z))*pulse;
  }
}`
const FRAGMENT = `
precision highp float;
varying vec3 shade,pos;
uniform float mode, day;
void main(){
  vec3 c=shade;
  if(mode==2.){
    float stratum = sin(pos.y*42.+sin(pos.x*3.+pos.z)*.7);
    c = pos.y < -1. ? vec3(.17,.135,.16)+stratum*.036 : vec3(.025,.36,.46)*exp(pos.y*2.);
    c *= (.54+.46*day)*(abs(pos.x)>5.999 ? .75 : 1.);
  }
  if(mode==3.){
    float r=length(gl_PointCoord-.5)*2.;
    float glow=exp(-r*r*5.)*.26+exp(-r*r*55.);
    gl_FragColor=vec4(c*glow*(1.-day*.97),1.);
  } else {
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
    ['viewProjection', 'lightDir', 'lightColor', 'ambient', 'mode', 'clock', 'day', 'size'].map((n) => [
      n,
      gl.getUniformLocation(program, n),
    ]),
  )

  const { e, field, mesh, agents } = blood
  const $ = (id) => document.getElementById(id)
  const mobile = innerWidth < 700
  const stride = mobile ? 4 : 2
  const grid = indices(gl, 384 / stride),
    ocean = indices(gl, 64)
  const land = gl.createBuffer(),
    sea = gl.createBuffer(),
    edges = gl.createBuffer()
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
    state.day = state.targetDay = replay ? 1 : 0.76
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
      if (state.autoOrbit) state.yaw = -1.05 + age * 0.068
      sync()
      if (age >= 16) {
        state.replay = false
        sync()
      }
    }
    const goal = 4000 * Math.floor(60 * ramp(age / 5))
    const level = ramp((age - 4) / 3) - 1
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
        measure('land', () => e.b3d_land(stride, 0.14 + state.day * 0.85, ...field, ...mesh)),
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
    const sides = upload(edges, e.b3d_edges(level, ...mesh))
    if (resetAgents || dt) {
      visits = measure('swarm', () =>
        e.b3d_swarm(seed, t, resetAgents ? -1 : dt, count, budget, ...field, ...agents),
      )
      resetAgents = false
      upload(swarm, count * 9, agents[0])
    }
    const len = e.b3d_frame(state.yaw, state.pitch, state.dist, width / height, state.day, ...mesh)
    const f = new Float32Array(e.memory.buffer, mesh[0], len)
    const startDraw = performance.now()
    gl.viewport(0, 0, width, height)
    gl.uniformMatrix4fv(uniform.viewProjection, false, f.subarray(0, 16))
    gl.uniform3fv(uniform.lightDir, f.subarray(16, 19))
    gl.uniform3fv(uniform.lightColor, f.subarray(19, 22))
    gl.uniform3fv(uniform.ambient, f.subarray(22, 25))
    gl.uniform1f(uniform.day, state.day)
    gl.uniform1f(uniform.clock, t)
    gl.uniform1f(uniform.size, ratio * (mobile ? 6 : 10) * Math.pow(8192 / count, 0.26))
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    draw(land, 0, 0, grid)
    draw(edges, sides, 2)
    draw(sea, 0, 1, ocean)
    if (treeSize) draw(trees, treeSize, 0)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE)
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
    const dt = Math.min((now - (last || now)) / 1000, 0.05)
    last = now
    if (!state.paused) state.time += dt
    const diff = state.targetDay - state.day
    state.day =
      reduced.matches || Math.abs(diff) < 0.02
        ? state.targetDay
        : state.day + Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.2 || 0.02)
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
    history.replaceState(null, '', '?seed=' + seed)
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
      state.dist = 22 - 3 * Math.sin((Math.PI * t) / 16)
      render(1 / 24)
    }
  reduced.addEventListener('change', () => {
    state.paused = reduced.matches
    sync()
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
