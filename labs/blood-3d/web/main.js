// Host for the Blood module: WebGL upload, input and the render loop.
// Geometry, camera, lighting and water are computed in ../src (Blood).
const STRIDE = 9
const CAPACITY = 1 << 17 // floats; checked against the module's return value

const canvas = document.getElementById('scene')
const fallback = document.getElementById('fallback')
const controls = document.getElementById('controls')
const dayButton = document.getElementById('day')
const motionButton = document.getElementById('motion')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

const state = { yaw: 0.65, pitch: 0.62, dist: 21, day: 1, targetDay: 1, time: 0, paused: reduced.matches, failed: false }

function fail(error) {
  state.failed = true
  console.error(error)
  document.getElementById('fallback-text').textContent =
    'The 3D scene could not start. It needs a browser with WebGL and WebAssembly.'
  fallback.hidden = false
  controls.hidden = true
}

const VERTEX = `
attribute vec3 position;
attribute vec3 normal;
attribute vec3 color;
uniform mat4 viewProjection;
uniform vec3 lightDir;
uniform vec3 lightColor;
uniform vec3 ambient;
varying vec3 shade;
void main() {
  float lit = max(dot(normal, lightDir), 0.0);
  shade = color * (ambient + lightColor * lit);
  gl_Position = viewProjection * vec4(position, 1.0);
}`

const FRAGMENT = `
precision mediump float;
varying vec3 shade;
void main() { gl_FragColor = vec4(shade, 1.0); }`

async function loadBlood(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`wasm ${response.status}`)
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {})
  const e = instance.exports
  e.__wasm_call_ctors()
  const alloc = () => {
    const ptr = e.blood_alloc(CAPACITY * 4, 16) >>> 0
    if (!ptr) throw new Error('allocation failed')
    return ptr
  }
  const ptr = alloc()
  // Views are recreated on each call: memory.grow detaches the old buffer.
  const read = (written) => {
    if (!written) throw new Error('buffer too small')
    return new Float32Array(e.memory.buffer, ptr, written >>> 0)
  }
  return {
    staticMesh: () => read(e.b3d_static(ptr, CAPACITY)),
    water: (t) => read(e.b3d_water(t, ptr, CAPACITY)),
    frame: (yaw, pitch, dist, aspect, day) => read(e.b3d_frame(yaw, pitch, dist, aspect, day, ptr, CAPACITY)),
  }
}

function compile(gl, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
  return shader
}

async function start() {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false })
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
    ['viewProjection', 'lightDir', 'lightColor', 'ambient'].map((n) => [n, gl.getUniformLocation(program, n)]))

  const staticData = blood.staticMesh()
  const staticCount = staticData.length / STRIDE
  const staticBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, staticData, gl.STATIC_DRAW)
  const waterBuffer = gl.createBuffer()

  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.CULL_FACE)

  function draw(buffer, count) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    attributes.forEach((location, i) => {
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, STRIDE * 4, i * 12)
    })
    gl.drawArrays(gl.TRIANGLES, 0, count)
  }

  function render() {
    const ratio = Math.min(devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio))
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    const f = blood.frame(state.yaw, state.pitch, state.dist, width / height, state.day)
    gl.uniformMatrix4fv(uniform.viewProjection, false, f.subarray(0, 16))
    gl.uniform3fv(uniform.lightDir, f.subarray(16, 19))
    gl.uniform3fv(uniform.lightColor, f.subarray(19, 22))
    gl.uniform3fv(uniform.ambient, f.subarray(22, 25))
    gl.clearColor(f[25], f[26], f[27], 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    draw(staticBuffer, staticCount)
    const water = blood.water(state.time)
    gl.bindBuffer(gl.ARRAY_BUFFER, waterBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, water, gl.DYNAMIC_DRAW)
    draw(waterBuffer, water.length / STRIDE)
  }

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
    state.day = reduced.matches || Math.abs(diff) < 0.02 ? state.targetDay : state.day + Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.2 || 0.02)
    try {
      render()
    } catch (error) {
      fail(error)
      return
    }
    if (!state.paused || state.day !== state.targetDay) request()
    else last = 0
  }

  function orbit(dYaw, dPitch) {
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
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => pointers.delete(e.pointerId))
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    zoom(Math.exp(e.deltaY * 0.001))
  }, { passive: false })

  const keys = {
    ArrowLeft: () => orbit(-0.12, 0), ArrowRight: () => orbit(0.12, 0),
    ArrowUp: () => orbit(0, 0.08), ArrowDown: () => orbit(0, -0.08),
    '+': () => zoom(0.9), '=': () => zoom(0.9), '-': () => zoom(1.1),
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
    state.targetDay = state.targetDay ? 0 : 1
    sync()
    request()
  })
  motionButton.addEventListener('click', () => {
    state.paused = !state.paused
    sync()
    request()
  })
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
