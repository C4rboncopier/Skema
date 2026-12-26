/*
 * What lies behind the page: a grid of small dots, like a breadboard. The ones around the pointer grow a little, and a
 * click sends a ring through them. Nothing else, so that text stays easy to read.
 */
const VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`

const FRAGMENT = `precision highp float;
uniform vec2 size; uniform vec2 mouse; uniform float near; uniform float scroll; uniform float dpr;
uniform vec3 paper; uniform vec3 copper; uniform vec4 ring; uniform float strength;

void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  vec2 way = vec2(0, scroll * .86);
  /* The whole dot has one size: the one of its middle. */
  vec2 dot = (floor((px + way) / 29.) + .5) * 29. - way;
  float close = near * exp(-pow(distance(dot, mouse) / 170., 2.));
  float wave = ring.w * exp(-pow((distance(dot, ring.xy) - ring.z) / 60., 2.));
  float grown = min(1., close + wave);
  float r = 1.1 + grown * .9;
  float ink = (1. - smoothstep(r - .4, r + .4, distance(px, dot))) * (.6 + grown * .4);
  gl_FragColor = vec4(mix(paper, copper, ink * strength), 1.);
}`

export function startGround(calm: () => boolean, ink = 1) {
  const canvas = document.createElement('canvas')
  canvas.className = 'ground'
  canvas.setAttribute('aria-hidden', 'true')
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  // Without it the page keeps its plain dots.
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.bindAttribLocation(program, 0, 'at')
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0)
  const at = (name: string) => gl.getUniformLocation(program, name)
  const [size, mouse, near, scroll, dpr, paper, copper, ring, strength] = [
    'size',
    'mouse',
    'near',
    'scroll',
    'dpr',
    'paper',
    'copper',
    'ring',
    'strength',
  ].map(at)
  document.body.prepend(canvas)
  document.documentElement.classList.add('has-ground')

  let ratio = 1
  const target = { x: innerWidth * 0.7, y: innerHeight * 0.4, near: 0 }
  const now = { ...target }
  let click = { x: 0, y: 0, start: -1e9 }
  let frame = 0
  let last = 0
  let lively = 0

  const resize = () => {
    ratio = Math.min(devicePixelRatio, 1.5)
    canvas.width = Math.round(innerWidth * ratio)
    canvas.height = Math.round(innerHeight * ratio)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(size!, innerWidth, innerHeight)
    gl.uniform1f(dpr!, ratio)
  }
  const colours = () => {
    const dark = document.documentElement.classList.contains('dark')
    gl.uniform3fv(paper!, dark ? [0.0784, 0.0863, 0.1216] : [0.9569, 0.9608, 0.9725])
    gl.uniform3fv(copper!, dark ? [0.31, 0.355, 0.53] : [0.62, 0.665, 0.8])
    gl.uniform1f(strength!, 0.8 * ink)
    wake()
  }
  const draw = (stamp: number) => {
    frame = 0
    const dt = Math.min(0.1, (stamp - last) / 1000)
    last = stamp
    const follow = 1 - Math.exp(-dt * 9)
    now.x += (target.x - now.x) * follow
    now.y += (target.y - now.y) * follow
    now.near += (target.near - now.near) * follow * 0.5
    const age = (stamp - click.start) / 1000
    gl.uniform2f(mouse!, now.x, now.y)
    gl.uniform1f(near!, now.near)
    gl.uniform1f(scroll!, calm() ? 0 : scrollY)
    gl.uniform4f(ring!, click.x, click.y, age * 900, age < 2 ? (1 - age / 2) ** 2 : 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    // It rests while nobody moves.
    if (stamp < lively && !document.hidden) wake()
  }
  const wake = () => (frame ||= requestAnimationFrame(draw))
  const stir = () => {
    lively = performance.now() + 900
    wake()
  }

  addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch' || calm()) return
      Object.assign(target, { x: event.clientX, y: event.clientY, near: 1 })
      stir()
    },
    { passive: true },
  )
  document.documentElement.addEventListener('pointerleave', () => {
    target.near = 0
    stir()
  })
  addEventListener('pointerdown', (event) => {
    if (calm()) return
    click = { x: event.clientX, y: event.clientY, start: performance.now() }
    lively = click.start + 2000
    wake()
  })
  addEventListener('scroll', stir, { passive: true })
  addEventListener('resize', () => {
    resize()
    stir()
  })
  document.addEventListener('visibilitychange', stir)
  resize()
  colours()
  return { colours }
}
