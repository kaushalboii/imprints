import { useEffect, useRef, useState } from 'react'
import HugeWord from './HugeWord'
import ButtonCustom from './ButtonCustom'

const FLOW_MODES = [
  { id: 'spiral', label: 'Reel' },
  { id: 'field', label: 'Wall' },
  { id: 'curve', label: 'Trail' },
  { id: 'cloud', label: 'Drift' },
]

const FOV = (40 * Math.PI) / 180
const BASE_EXTRAS = { fit: 0, bend: 0, smear: 0, backAlpha: 0.25 }
const IDENTITY_QUAT = [0, 0, 0, 1]

function hashVal(a, b) {
  let c = (0x165667b1 * a + 0x27d4eb2f * b) >>> 0
  c = Math.imul(c ^ (c >>> 15), 1 | c)
  return (((c ^= c + Math.imul(c ^ (c >>> 7), 61 | c)) ^ (c >>> 14)) >>> 0) / 0x100000000
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const wrapMod = (a, b) => ((a % b) + b) % b

function spiralUnit(vp) {
  return vp.height / (vp.width < 900 ? 6.6 : 5.04)
}

function lissajousPoint(t) {
  const b = t * Math.PI * 2
  return [
    24 * Math.sin(b) + 5 * Math.sin(3 * b),
    11 * Math.sin(2 * b) + 3 * Math.cos(b),
    4 * Math.cos(b) - 2 * Math.sin(2 * b),
  ]
}

let cachedCurveTable = null
function getCurveTable() {
  if (cachedCurveTable) return cachedCurveTable
  const cum = new Float64Array(1025)
  let prev = lissajousPoint(0)
  for (let i = 1; i <= 1024; i++) {
    const p = lissajousPoint(i / 1024)
    cum[i] = cum[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2])
    prev = p
  }
  const totalLen = cum[1024]
  const params = new Float64Array(1025)
  let idx = 0
  for (let i = 0; i <= 1024; i++) {
    const target = (i / 1024) * totalLen
    while (idx < 1024 && cum[idx + 1] < target) idx++
    const span = cum[idx + 1] - cum[idx] || 1
    params[i] = (idx + (target - cum[idx]) / span) / 1024
  }
  cachedCurveTable = { params, length: totalLen }
  return cachedCurveTable
}

function sampleCurve(t) {
  const { params } = getCurveTable()
  const c = 1024 * wrapMod(t, 1)
  const d = Math.floor(c)
  const e = params[d] + (params[Math.min(d + 1, 1024)] - params[d]) * (c - d)
  const [x, y, z] = lissajousPoint(e)
  const [x2, y2] = lissajousPoint(e + 5e-4)
  const len = Math.hypot(x2 - x, y2 - y) || 1
  return { x, y, z, nx: -(y2 - y) / len, ny: (x2 - x) / len }
}

const POSES = {
  field(i, count, state, vp) {
    const baseW = clamp(0.14 * vp.width, 130, 250)
    const cols = Math.min(6, Math.max(1, count))
    const rows = Math.max(1, Math.ceil(count / cols))
    const spanW = Math.max(1.35 * vp.width, cols * baseW * 1.9)
    const spanH = Math.max(1.35 * vp.height, rows * baseW * 1.9)
    const colW = spanW / cols
    const rowH = spanH / rows
    const col = i % cols
    const row = Math.floor(i / cols)
    const sx = (col + 0.5 + (row % 2) * 0.35 + (hashVal(i, 1) - 0.5) * 0.4) * colW
    const sy = (row + 0.5 + (hashVal(i, 2) - 0.5) * 0.4) * rowH
    const x = wrapMod(sx + state.panX, spanW) - spanW / 2
    const y = wrapMod(sy + state.panY, spanH) - spanH / 2
    const margin = Math.min(spanW / 2 - Math.abs(x), spanH / 2 - Math.abs(y))
    return {
      x,
      y: -y,
      z: -320 + 420 * hashVal(i, 3),
      q: IDENTITY_QUAT,
      width: baseW * (0.78 + 0.45 * hashVal(i, 4)),
      curve: 0,
      alpha: count <= 3 ? 1 : smoothstep(0, 0.45 * Math.min(colW, rowH), margin),
      shade: 1,
      ...BASE_EXTRAS,
    }
  },
  spiral(i, count, state, vp) {
    const u = spiralUnit(vp)
    const aspectPad = (4 / 3) * 1.15
    const curveVal = 1 / (((aspectPad * aspectPad) / 1.6) * u)
    if (count <= 1) {
      const a = Math.PI / 2 + 0.25 * Math.sin(state.time * 0.7) - state.travel * 0.75
      const halfA = (Math.PI / 2 - a) / 2
      return {
        x: 1.35 * Math.cos(a) * u,
        y: (0.12 * Math.sin(state.time * 0.9) - 0.1) * u,
        z: 1.85 * Math.sin(a) * u,
        q: [0, Math.sin(halfA), 0, Math.cos(halfA)],
        width: 1.4 * u,
        curve: curveVal,
        alpha: 1,
        shade: 1,
        fit: 1,
        bend: 0.06 / u,
        smear: 1,
        backAlpha: 1,
      }
    }
    const h = wrapMod(i + state.travel, count) - count / 2
    const angleStep =
      count < 10 ? Math.min(1.12, (Math.PI * 1.9) / count) : count <= 14 ? 0.58 : 0.525
    const yStep = count < 10 ? Math.min(0.85, 4.6 / count) : count <= 14 ? 0.52 : 0.5
    const angle = 2.0 + angleStep * h
    const halfA = (Math.PI / 2 - angle) / 2
    const s = Math.sin(halfA)
    const fadeEdge = count <= 3 ? 0 : Math.min(1.35, count * 0.18)
    return {
      x: 2 * Math.cos(angle) * u,
      y: (yStep * h - 0.2) * u,
      z: 2 * Math.sin(angle) * u,
      q: [0, s, 0, Math.cos(halfA)],
      width: 1.15 * u,
      curve: curveVal,
      alpha: count <= 3 ? 1 : smoothstep(count / 2, count / 2 - fadeEdge, Math.abs(h)),
      shade: 1,
      fit: 1,
      bend: 0.1 / u,
      smear: 1,
      backAlpha: 1,
    }
  },
  curve(i, count, state, vp) {
    const scale = vp.height / 9
    if (count <= 1) {
      return {
        x: 0,
        y: 0,
        z: 2.2 * scale,
        q: IDENTITY_QUAT,
        width: 2.2 * scale,
        curve: 0,
        alpha: 1,
        shade: 1,
        ...BASE_EXTRAS,
        fit: 1,
      }
    }
    const { length } = getCurveTable()
    const span = clamp(count / 55, 0.18, 1)
    let dFrac = wrapMod(i / count - wrapMod(state.loop, 1), 1)
    if (dFrac > 0.5) dFrac -= 1
    const sampleFrac = wrapMod(state.loop + dFrac * span, 1)
    const pt = sampleCurve(sampleFrac)
    const cam = sampleCurve(state.loop)
    const j = -0.9 + 1.8 * hashVal(i, 21)
    const n = -0.65 + 1.3 * hashVal(i, 22)
    const w = 0.22 + 0.22 * hashVal(i, 23)
    const x = pt.x + pt.nx * j - cam.x
    const y = pt.y + pt.ny * j - cam.y
    const z = pt.z + n - cam.z
    const df = Math.abs(dFrac) * span
    const distXY = Math.hypot(x, y)
    const distCam = Math.hypot(x, y, 10 - z)
    return {
      x: x * scale,
      y: y * scale,
      z: z * scale,
      q: IDENTITY_QUAT,
      width: w * (df * length < 8.25 && distXY < 5.5 ? 1 + Math.pow(1 - distXY / 5.5, 3) * 11 : 1) * scale,
      curve: 0,
      alpha: 1 - smoothstep(14, 40, distCam),
      shade: 1,
      ...BASE_EXTRAS,
    }
  },
  cloud(i, count, state, vp) {
    const spanW = Math.max(1.5, Math.min(4, count * 0.25)) * vp.width
    const spanH = Math.max(1.5, Math.min(4, count * 0.25)) * vp.height
    const spd = 0.5 + 0.5 * hashVal(i, 31)
    const x = wrapMod(hashVal(i, 32) * spanW + state.drift * spd * 0.06 * vp.height + state.cloudX, spanW) - spanW / 2
    const y = wrapMod(hashVal(i, 33) * spanH + state.cloudY, spanH) - spanH / 2
    const depth = 3.2 - wrapMod(3.0 * hashVal(i, 34) + state.depth, 3.0)
    return {
      x,
      y: -y,
      z: (vp.height / 2 / Math.tan(FOV / 2)) * (1 - depth),
      q: IDENTITY_QUAT,
      width: 0.24 * vp.height,
      curve: 0,
      alpha: count <= 3 ? 1 : smoothstep(3.3, 2.8, depth) * smoothstep(0.08, 0.35, depth),
      shade: 1,
      ...BASE_EXTRAS,
      fit: 1,
    }
  },
}

function makeHiddenPose(pose) {
  return { ...pose, z: pose.z - 1600, alpha: 0 }
}

function slerpQuat(a, b, t) {
  let [bx, by, bz, bw] = b
  let dot = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw
  if (dot < 0) {
    dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw
  }
  let s0 = 1 - t
  let s1 = t
  if (dot < 0.9995) {
    const theta = Math.acos(dot)
    const sinT = Math.sin(theta)
    s0 = Math.sin((1 - t) * theta) / sinT
    s1 = Math.sin(t * theta) / sinT
  }
  const out = [a[0] * s0 + bx * s1, a[1] * s0 + by * s1, a[2] * s0 + bz * s1, a[3] * s0 + bw * s1]
  const len = Math.hypot(...out) || 1
  return [out[0] / len, out[1] / len, out[2] / len, out[3] / len]
}

function lerpPose(a, b, t) {
  const mix = (x, y) => x + (y - x) * t
  return {
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
    z: mix(a.z, b.z),
    q: slerpQuat(a.q, b.q, t),
    width: mix(a.width, b.width),
    curve: mix(a.curve, b.curve),
    alpha: mix(a.alpha, b.alpha),
    shade: mix(a.shade, b.shade),
    fit: mix(a.fit, b.fit),
    bend: mix(a.bend, b.bend),
    smear: mix(a.smear, b.smear),
    backAlpha: mix(a.backAlpha, b.backAlpha),
  }
}

const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

const VERT_SHADER = `#version 300 es
in vec2 a_pos;
uniform mat4 u_proj;
uniform vec3 u_camera;
uniform vec3 u_position;
uniform vec4 u_quat;
uniform vec2 u_size;
uniform float u_curve;
uniform float u_bend;
uniform float u_smear;
out vec2 v_uv;

vec3 rotate(vec4 q, vec3 v) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

void main() {
  vec2 p = (a_pos - 0.5) * u_size;
  vec3 local = vec3(p, 0.0);
  if (abs(u_curve) > 1e-6) {
    float a = p.x * u_curve;
    local.x = sin(a) / u_curve;
    local.z = (cos(a) - 1.0) / u_curve;
  }
  vec3 world = u_position + rotate(u_quat, local);
  vec3 view = world - u_camera;
  view.x += u_bend * world.y * world.y;
  view.x += sin(a_pos.y * 3.14159265) * u_smear;
  v_uv = vec2(a_pos.x, 1.0 - a_pos.y);
  gl_Position = u_proj * vec4(view, 1.0);
}`

const FRAG_SHADER = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec4 u_crop;
uniform vec2 u_size;
uniform float u_radius;
uniform float u_alpha;
uniform float u_shade;
uniform float u_backAlpha;
uniform vec3 u_backTint;
uniform float u_reveal;
uniform float u_seed;
uniform float u_time;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float sdRoundRect(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - halfSize + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 extent = u_size * 0.5;
  float d = sdRoundRect((v_uv - 0.5) * u_size, extent, min(u_radius, min(extent.x, extent.y)));
  float edge = 1.0 - smoothstep(-0.75, 0.75, d);

  float cellSize = min(u_size.x, u_size.y) / 28.0;
  vec2 px = v_uv * u_size;
  vec2 cell = floor(px / cellSize);
  float order = hash(cell + u_seed * 17.0);
  float blobs = valueNoise(cell * 0.11 + vec2(u_seed * 31.0, u_time * 0.25));
  float noise = min(floor((blobs * 0.8 + order * 0.2) * 5.0) / 4.0, 1.0);
  float dissolve = clamp(u_reveal * 2.0, 0.0, 1.0);
  float sharpen = clamp(u_reveal * 2.0 - 1.0, 0.0, 1.0);
  float show = step(order, dissolve);
  vec2 pixelUv = v_uv;
  if (u_reveal < 1.0) {
    float size = cellSize / exp2(floor(sharpen * 5.0));
    pixelUv = (floor(px / size) + 0.5) * size / u_size;
  }
  vec2 uv = pixelUv * u_crop.xy + u_crop.zw;
  vec4 c;
  float shade = u_shade;
  float a = u_alpha * edge * (0.35 + 0.65 * u_shade);
  if (gl_FrontFacing) {
    c = texture(u_tex, uv);
  } else {
    vec2 o = vec2(1.0 / 26.0);
    c = (texture(u_tex, uv + vec2(-o.x, -o.y)) + texture(u_tex, uv + vec2(o.x, -o.y))
      + texture(u_tex, uv + vec2(-o.x, o.y)) + texture(u_tex, uv + vec2(o.x, o.y))) * 1.0
      + (texture(u_tex, uv + vec2(0.0, -o.y)) + texture(u_tex, uv + vec2(-o.x, 0.0))
      + texture(u_tex, uv + vec2(o.x, 0.0)) + texture(u_tex, uv + vec2(0.0, o.y))) * 2.0
      + texture(u_tex, uv) * 4.0;
    c /= 16.0;
  }
  float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  c.rgb = mix(vec3(mix(0.18, 0.72, noise)), mix(vec3(luma), c.rgb, sharpen), show);
  if (!gl_FrontFacing) {
    c.rgb = mix(c.rgb * shade, u_backTint, 0.90);
    shade = 1.0;
    a *= u_backAlpha;
  }
  outColor = vec4(c.rgb * shade * a, a);
}`

function compileShader(gl, type, src) {
  const s = gl.createShader(type)
  if (!s) return null
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn('[shot-flow]', gl.getShaderInfoLog(s))
    gl.deleteShader(s)
    return null
  }
  return s
}

function buildProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER)
  if (!vs || !fs) return null
  const p = gl.createProgram()
  gl.attachShader(p, vs)
  gl.attachShader(p, fs)
  gl.linkProgram(p)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.warn('[shot-flow]', gl.getProgramInfoLog(p))
    gl.deleteProgram(p)
    return null
  }
  return p
}

function uploadTexture(gl, source) {
  const maxDim = Math.max(source.naturalWidth || source.width, source.naturalHeight || source.height)
  const scale = Math.min(1, 1024 / maxDim)
  const w = Math.max(1, Math.round((source.naturalWidth || source.width) * scale))
  const h = Math.max(1, Math.round((source.naturalHeight || source.height) * scale))
  let upload = source
  if (scale < 1) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.drawImage(source, 0, 0, w, h)
      upload = c
    }
  }
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  try {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, upload)
  } catch {
    gl.deleteTexture(tex)
    return null
  }
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return { handle: tex, width: w, height: h }
}

function projectCardCenter(pose, cardW, cardH, camera, projMat, vp) {
  const vx = pose.x - camera.x
  const vy = pose.y - camera.y
  const vz = pose.z - camera.z
  const clipW = -vz
  if (clipW <= 10) return null
  const clipX = projMat[0] * vx
  const clipY = projMat[5] * vy
  const sx = (clipX / clipW * 0.5 + 0.5) * vp.width
  const sy = (0.5 - (clipY / clipW) * 0.5) * vp.height
  const yawFacing = Math.max(0.2, Math.abs(1 - 2 * (pose.q[1] * pose.q[1] + pose.q[2] * pose.q[2])))
  const pxW = (projMat[0] * cardW * yawFacing) / clipW * 0.5 * vp.width
  const pxH = (projMat[5] * cardH) / clipW * 0.5 * vp.height
  return { sx, sy, halfW: Math.abs(pxW) * 0.5, halfH: Math.abs(pxH) * 0.5, z: pose.z }
}

export default function ShotFlow({ shots, onSelectShot, onTexturesReady, onOpenUpload }) {
  const canvasRef = useRef(null)
  const engineRef = useRef(null)
  const hitBoxesRef = useRef([])
  const dragDistRef = useRef(0)
  const modeRefs = useRef({})
  const cardsRef = useRef([])
  const hasMountedFlowRef = useRef(false)
  const flowStateRef = useRef({
    panX: 0,
    panY: 0,
    travel: 0,
    loop: 0,
    cloudX: 0,
    cloudY: 0,
    depth: 0,
    time: 0,
    drift: 0,
    targetLoop: 0,
    targetDepth: 0,
  })
  const [mode, setMode] = useState('spiral')
  const [modePill, setModePill] = useState({ x: 0, width: 0, ready: false })
  const [webglFailed, setWebglFailed] = useState(false)

  const mediaSignature = shots
    .map((s) => `${s.id}:${s.thumbBitmap ? 'bmp' : s.thumbUrl || s.url}`)
    .join('|')

  useEffect(() => {
    const byId = new Map(shots.map((s) => [s.id, s]))
    for (const card of cardsRef.current) {
      const latest = byId.get(card.shot?.id)
      if (latest) card.shot = latest
    }
  }, [shots])

  useEffect(() => {
    const updatePill = () => {
      const btn = modeRefs.current[mode]
      if (!btn) return
      setModePill({ x: btn.offsetLeft, width: btn.offsetWidth, ready: true })
    }
    updatePill()
    const parent = modeRefs.current[mode]?.parentElement
    let ro
    if (typeof ResizeObserver !== 'undefined' && parent) {
      ro = new ResizeObserver(updatePill)
      ro.observe(parent)
    }
    window.addEventListener('resize', updatePill)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', updatePill)
    }
  }, [mode, shots.length])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    if (!shots.length) {
      onTexturesReady?.()
      return
    }

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
    })
    if (!gl) {
      setWebglFailed(true)
      onTexturesReady?.()
      return
    }

    const prog = buildProgram(gl)
    if (!prog) {
      setWebglFailed(true)
      onTexturesReady?.()
      return
    }

    const u = {
      proj: gl.getUniformLocation(prog, 'u_proj'),
      camera: gl.getUniformLocation(prog, 'u_camera'),
      position: gl.getUniformLocation(prog, 'u_position'),
      quat: gl.getUniformLocation(prog, 'u_quat'),
      size: gl.getUniformLocation(prog, 'u_size'),
      curve: gl.getUniformLocation(prog, 'u_curve'),
      tex: gl.getUniformLocation(prog, 'u_tex'),
      crop: gl.getUniformLocation(prog, 'u_crop'),
      radius: gl.getUniformLocation(prog, 'u_radius'),
      alpha: gl.getUniformLocation(prog, 'u_alpha'),
      shade: gl.getUniformLocation(prog, 'u_shade'),
      bend: gl.getUniformLocation(prog, 'u_bend'),
      smear: gl.getUniformLocation(prog, 'u_smear'),
      backAlpha: gl.getUniformLocation(prog, 'u_backAlpha'),
      backTint: gl.getUniformLocation(prog, 'u_backTint'),
      reveal: gl.getUniformLocation(prog, 'u_reveal'),
      seed: gl.getUniformLocation(prog, 'u_seed'),
      time: gl.getUniformLocation(prog, 'u_time'),
    }

    const strip = new Float32Array(100)
    for (let i = 0; i <= 24; i++) {
      strip.set([i / 24, 1, i / 24, 0], 4 * i)
    }

    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    const vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, strip, gl.STATIC_DRAW)
    const posLoc = gl.getAttribLocation(prog, 'a_pos')
    gl.enableVertexAttribArray(posLoc)
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

    gl.useProgram(prog)
    gl.uniform1i(u.tex, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)

    const fallbackTex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, fallbackTex)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([128, 128, 128, 255]),
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)

    // Strictly 1 slot per memory — never duplicate uploaded photos
    const count = shots.length
    const cards = shots.map((s) => ({ shot: s, texture: null, aspect: 0.75, loadedAt: null }))
    cardsRef.current = cards
    const maxSlots = count

    const vp = { width: 1, height: 1 }
    const state = flowStateRef.current
    const vel = { panX: 0, panY: 0, travel: 0, loop: 0, cloudX: 0, cloudY: 0, depth: 0, time: 0, drift: 0 }
    let targetLoop = state.targetLoop || 0
    let targetDepth = state.targetDepth || 0
    const camera = { x: 0, y: 0, z: 1 }
    const scrollSpin = { speed: 0, target: 0, direction: 1 }
    const pointerNdc = { x: 0, y: 0 }
    let curMode = mode
    let fromPoses = hasMountedFlowRef.current ? null : 'hidden'
    hasMountedFlowRef.current = true
    let morphStart = 0
    let introDoneAt = 0
    let introOrder = []
    let disposed = false
    let rafId = 0
    let elapsedTotal = 0
    let lastNow = performance.now()
    let projMat = new Float32Array(16)

    const syncBackTint = () => {
      const probe = document.createElement('span')
      probe.style.backgroundColor = 'var(--neutral-surface-background)'
      probe.style.display = 'none'
      ;(canvas.parentElement || document.body).appendChild(probe)
      const rgb = getComputedStyle(probe).backgroundColor
      probe.remove()
      const m = rgb.match(/\d+(\.\d+)?/g)
      if (!m || m.length < 3) return
      gl.useProgram(prog)
      gl.uniform3f(u.backTint, Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255)
    }
    syncBackTint()

    const themeObs = new MutationObserver(syncBackTint)
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

    const resize = () => {
      const w = Math.max(1, canvas.clientWidth)
      const h = Math.max(1, canvas.clientHeight)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      gl.viewport(0, 0, canvas.width, canvas.height)
      vp.width = w
      vp.height = h
      camera.z = h / 2 / Math.tan(FOV / 2)
      const far = camera.z + 6000
      const f = 1 / Math.tan(FOV / 2)
      const asp = w / h
      projMat = new Float32Array([
        f / asp, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + 10) / (10 - far), -1,
        0, 0, (2 * far * 10) / (10 - far), 0,
      ])
      gl.useProgram(prog)
      gl.uniformMatrix4fv(u.proj, false, projMat)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()

    let loadedCount = 0
    let readyFired = false
    const fireReady = () => {
      if (!readyFired && !disposed) {
        readyFired = true
        onTexturesReady?.()
      }
    }
    const readyTimeout = window.setTimeout(fireReady, 2200)

    shots.forEach((shot, i) => {
      if (shot.thumbBitmap) {
        const tex = uploadTexture(gl, shot.thumbBitmap)
        if (tex) {
          cards[i].texture = tex
          cards[i].aspect = tex.width / tex.height
          cards[i].loadedAt = elapsedTotal
        }
        loadedCount += 1
        if (loadedCount >= Math.min(8, count)) fireReady()
        return
      }
      const src = shot.thumbUrl || shot.url
      if (!src) {
        loadedCount += 1
        if (loadedCount >= count) fireReady()
        return
      }
      const img = new Image()
      if (!/^(data|blob):/i.test(src)) {
        img.crossOrigin = 'anonymous'
      }
      img.decoding = 'async'
      img.onload = () => {
        if (disposed) return
        const tex = uploadTexture(gl, img)
        if (!tex) return
        cards[i].texture = tex
        cards[i].aspect = tex.width / tex.height
        cards[i].loadedAt = elapsedTotal
        loadedCount += 1
        if (loadedCount >= Math.min(8, count)) fireReady()
      }
      img.onerror = () => {
        loadedCount += 1
        if (loadedCount >= count) fireReady()
      }
      img.src = src
    })

    const getPoseAt = (m, i) => POSES[m](i, count, state, vp)

    const evalPose = (i) => {
      const target = getPoseAt(curMode, i)
      if (!fromPoses) return target
      const delay = fromPoses === 'hidden' ? (introOrder[i] ?? 0) * 0.8 : 0.45 * hashVal(i, 9)
      const t = clamp((elapsedTotal - morphStart - delay) / 1.4, 0, 1)
      if (t >= 1) return target
      return lerpPose(
        fromPoses === 'hidden' ? makeHiddenPose(target) : fromPoses[i],
        target,
        fromPoses === 'hidden' ? 1 - Math.pow(1 - t, 3) : easeInOutCubic(t),
      )
    }

    const ys = Array.from({ length: maxSlots }, (_, i) => getPoseAt(curMode, i).y)
    const idxByY = ys.map((_, i) => i).sort((a, b) => ys[b] - ys[a])
    introOrder = Array(maxSlots)
    idxByY.forEach((slotIdx, rank) => {
      introOrder[slotIdx] = maxSlots > 1 ? rank / (maxSlots - 1) : 0
    })

    let drag = null
    const panDelta = (dx, dy) => {
      if (curMode === 'field') return { panX: 1.2 * dx, panY: 1.2 * dy }
      if (curMode === 'cloud') return { cloudX: dx, cloudY: dy }
      return {}
    }
    const addObj = (dst, src, mul = 1) => {
      for (const k of Object.keys(src)) dst[k] += (src[k] ?? 0) * mul
    }
    const pushSpin = (delta, factor) => {
      scrollSpin.target = clamp(scrollSpin.target + delta * factor, -2, 2)
      if (delta !== 0) scrollSpin.direction = Math.sign(delta)
    }

    const onPointerMove = (e) => {
      pointerNdc.x = (e.clientX / window.innerWidth) * 2 - 1
      pointerNdc.y = (e.clientY / window.innerHeight) * 2 - 1
      if (!drag || e.pointerId !== drag.id) {
        const rect = canvas.getBoundingClientRect()
        const lx = e.clientX - rect.left
        const ly = e.clientY - rect.top
        const list = hitBoxesRef.current
        let hit = false
        for (let i = list.length - 1; i >= 0; i--) {
          const b = list[i]
          if (Math.abs(lx - b.sx) <= b.halfW && Math.abs(ly - b.sy) <= b.halfH) {
            hit = true
            break
          }
        }
        canvas.style.cursor = hit ? 'pointer' : 'grab'
        return
      }
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      dragDistRef.current += Math.hypot(dx, dy)
      const now = performance.now()
      const dt = Math.max(1, now - drag.t) / 1000
      if (curMode === 'spiral') pushSpin(-dy - dx, 45e-5)
      if (curMode === 'curve') targetLoop += (0.8 * ((-dy - dx) * 2)) / (4 * vp.height)
      const d = panDelta(dx, dy)
      addObj(state, d)
      for (const k of Object.keys(vel)) vel[k] = 0
      addObj(vel, d, 1 / dt)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: now }
    }

    const onPointerDown = (e) => {
      if (e.button !== 0) return
      dragDistRef.current = 0
      canvas.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }
      for (const k of Object.keys(vel)) vel[k] = 0
      canvas.dataset.dragging = ''
      canvas.style.cursor = 'grabbing'
    }

    const onPointerUp = (e) => {
      if (!drag || e.pointerId !== drag.id) return
      if (performance.now() - drag.t > 80) {
        for (const k of Object.keys(vel)) vel[k] = 0
      }
      drag = null
      delete canvas.dataset.dragging
      canvas.style.cursor = 'grab'
    }

    const onWheel = (e) => {
      e.preventDefault()
      if (curMode === 'spiral') pushSpin(e.deltaY, 15e-5)
      else if (curMode === 'curve') targetLoop += (0.8 * e.deltaY) / (4 * vp.height)
      else if (curMode === 'cloud') targetDepth += (e.deltaY / vp.height) * 1.5
      else addObj(vel, panDelta(-e.deltaX, -e.deltaY), 4)
    }

    window.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const frame = (now) => {
      if (disposed) return
      rafId = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (now - lastNow) / 1000)
      lastNow = now
      elapsedTotal += dt

      if (!reducedMotion) {
        if (curMode === 'field') {
          state.panX += 14 * dt
          state.panY += 6 * dt
        } else if (curMode === 'curve') {
          targetLoop += 0.004 * dt
        } else if (curMode === 'cloud') {
          targetDepth += 0.05 * dt
        }
      }

      if (!drag) {
        if (reducedMotion) {
          for (const k of Object.keys(vel)) vel[k] = 0
        }
        addObj(state, vel, dt)
        const decay = Math.exp(-3.5 * dt)
        for (const k of Object.keys(vel)) vel[k] *= decay
      }

      const f60 = 60 * dt
      const idleSpin =
        curMode !== 'spiral' || reducedMotion || count <= 1
          ? 0
          : 0.0085 * scrollSpin.direction
      scrollSpin.target =
        idleSpin + (scrollSpin.target - idleSpin) * Math.pow(0.92, f60)
      scrollSpin.speed += (scrollSpin.target - scrollSpin.speed) * (1 - Math.pow(0.9, f60))
      state.travel -= scrollSpin.speed * f60
      state.loop += (targetLoop - state.loop) * (1 - Math.exp(-3.5 * dt))
      state.depth += (targetDepth - state.depth) * (1 - Math.pow(0.88, f60))
      state.targetLoop = targetLoop
      state.targetDepth = targetDepth
      if (!reducedMotion) {
        state.time += dt
        state.drift += dt
      }

      const camFollow = 1 - Math.exp(-4 * dt)
      camera.x += (pointerNdc.x * 50 - camera.x) * camFollow
      camera.y += (-pointerNdc.y * 50 - camera.y) * camFollow

      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.useProgram(prog)
      gl.bindVertexArray(vao)
      gl.uniform3f(u.camera, camera.x, camera.y, camera.z)
      gl.activeTexture(gl.TEXTURE0)
      gl.uniform1f(u.time, state.time)

      const drawList = []
      for (let i = 0; i < maxSlots; i++) {
        const card = cards[i]
        const pose = evalPose(i)
        if (pose.alpha <= 0.002) continue
        const reveal =
          card.loadedAt === null
            ? 0
            : card.loadedAt <= introDoneAt
              ? 1
              : clamp((elapsedTotal - card.loadedAt) / 1.1, 0, 1)
        drawList.push({ index: i, card, pose, reveal })
      }
      drawList.sort((a, b) => a.pose.z - b.pose.z)

      const unit = spiralUnit(vp)
      const boxes = []
      for (const { index, card, pose, reveal } of drawList) {
        const tex = card.texture
        const aspect = 0.75 + (card.aspect - 0.75) * easeInOutCubic(reveal)
        const cardW = pose.width * (1 - pose.fit + pose.fit * aspect)
        const cardH = cardW / aspect
        const texAsp = tex ? tex.width / tex.height : aspect
        const cropX = texAsp > aspect ? aspect / texAsp : 1
        const cropY = texAsp > aspect ? 1 : texAsp / aspect

        gl.bindTexture(gl.TEXTURE_2D, tex ? tex.handle : fallbackTex)
        gl.uniform3f(u.position, pose.x, pose.y, pose.z)
        gl.uniform4f(u.quat, pose.q[0], pose.q[1], pose.q[2], pose.q[3])
        gl.uniform2f(u.size, cardW, cardH)
        gl.uniform1f(u.curve, pose.curve)
        gl.uniform4f(u.crop, cropX, cropY, (1 - cropX) / 2, (1 - cropY) / 2)
        gl.uniform1f(u.radius, 0.035 * Math.min(cardW, cardH))
        gl.uniform1f(u.alpha, pose.alpha)
        gl.uniform1f(u.shade, pose.shade)
        gl.uniform1f(u.bend, pose.bend)
        gl.uniform1f(u.smear, pose.smear * scrollSpin.speed * 2 * unit)
        gl.uniform1f(u.backAlpha, pose.backAlpha)
        gl.uniform1f(u.reveal, reveal)
        gl.uniform1f(u.seed, hashVal(index, 23))
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 50)

        if (pose.alpha > 0.25) {
          const box = projectCardCenter(pose, cardW, cardH, camera, projMat, vp)
          if (box) boxes.push({ ...box, shot: card.shot })
        }
      }
      hitBoxesRef.current = boxes
    }

    engineRef.current = {
      setMode: (nextMode) => {
        if (nextMode === curMode) return
        fromPoses = Array.from({ length: maxSlots }, (_, i) => evalPose(i))
        curMode = nextMode
        morphStart = elapsedTotal
        for (const k of Object.keys(vel)) vel[k] = 0
      },
    }

    rafId = requestAnimationFrame(frame)

    return () => {
      disposed = true
      cardsRef.current = []
      cancelAnimationFrame(rafId)
      window.clearTimeout(readyTimeout)
      ro.disconnect()
      themeObs.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('wheel', onWheel)
      for (const c of cards) {
        if (c.texture) gl.deleteTexture(c.texture.handle)
      }
      gl.deleteTexture(fallbackTex)
      gl.deleteBuffer(vbo)
      gl.deleteVertexArray(vao)
      gl.deleteProgram(prog)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaSignature])

  useEffect(() => {
    engineRef.current?.setMode(mode)
  }, [mode])

  const handleCanvasClick = (e) => {
    if (dragDistRef.current > 8) return
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const list = hitBoxesRef.current
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]
      if (Math.abs(x - b.sx) <= b.halfW && Math.abs(y - b.sy) <= b.halfH) {
        onSelectShot?.(b.shot, {
          left: rect.left + b.sx - b.halfW,
          top: rect.top + b.sy - b.halfH,
          width: b.halfW * 2,
          height: b.halfH * 2,
        })
        return
      }
    }
  }

  return (
    <div className="shot-flow">
      <div className="shot-flow-huge">
        <HugeWord word="imprints" enter />
      </div>

      {shots.length === 0 ? (
        <div
          style={{
            position: 'relative',
            zIndex: 4,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 'var(--space-16)',
            textAlign: 'center',
            padding: 'var(--space-24)',
          }}
        >
          <p className="body" style={{ color: 'var(--neutral-content-support)' }}>
            Your private memories vault is empty.
          </p>
          <ButtonCustom
            type="button"
            variant="secondary"
            size="m"
            label="Add your first memory"
            onClick={onOpenUpload}
          />
        </div>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            className="shot-flow-canvas"
            onClick={handleCanvasClick}
            title="Drag or scroll to move · Click any memory to inspect"
          />
          {webglFailed && (
            <div className="caption" style={{ zIndex: 4 }}>
              WebGL2 unavailable — switch to Grid or Map above.
            </div>
          )}
          <div className="shot-flow-modes">
            <div
              className="shot-switch"
              data-ready={modePill.ready ? '' : undefined}
              role="group"
              aria-label="Flow layout"
              style={{
                '--shot-switch-pill-x': `${modePill.x}px`,
                '--shot-switch-pill-width': `${modePill.width}px`,
              }}
            >
              <span
                className="shot-switch-pill"
                data-hidden={!modePill.ready ? '' : undefined}
                aria-hidden="true"
              />
              {FLOW_MODES.map((m) => (
                <button
                  key={m.id}
                  ref={(el) => {
                    modeRefs.current[m.id] = el
                  }}
                  type="button"
                  className="shot-switch-item label"
                  data-selected={mode === m.id ? '' : undefined}
                  aria-pressed={mode === m.id}
                  onClick={() => setMode(m.id)}
                >
                  <span className="shot-switch-text">{m.label}</span>
                  <span className="shot-switch-roll" aria-hidden="true">
                    <span className="shot-switch-roll-row">
                      {m.label.split('').map((c, i) => (
                        <span key={i} className="shot-switch-letter" style={{ '--letter-index': i }}>
                          {c}
                        </span>
                      ))}
                    </span>
                    <span className="shot-switch-roll-row">
                      {m.label.split('').map((c, i) => (
                        <span key={i} className="shot-switch-letter" style={{ '--letter-index': i }}>
                          {c}
                        </span>
                      ))}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="imprints-flow-click-hint caption">
            Drag or scroll · Click a memory to open
          </div>
        </>
      )}
    </div>
  )
}
