// The drawn fly: bundled fibres between connected neurons, and their cell bodies.
import * as THREE from 'three'

export async function fetchStrands(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const len = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), d = { giant: head.giant }
  let at = 4 + len
  const as = { nodes: Uint16Array, cells: Uint16Array, neuron: Uint32Array, from: Uint16Array, to: Uint16Array, path: Uint16Array, frameLen: Uint16Array, frames: Uint16Array }
  for (const [name, size] of head.sections) { d[name] = new (as[name] || Uint8Array)(buf.slice(at, at + size)); at += size }
  for (const k of ['nodes', 'cells']) d[k] = Float32Array.from(d[k], (v, i) => v / 3200 - [7, 7, 14][i % 3])
  const list = []; let f = 0
  for (const n of d.frameLen) list.push(d.frames.subarray(f, f += n))
  d.record = list
  return d
}

const TEX = 256
const COMMON = `
uniform float uTime, uRest, uGlow; uniform vec3 uEye;
const vec3 SIGHT = vec3(.16, .46, 1.), MIND = vec3(1., .50, .13), BODY = vec3(1., .13, .045);
vec3 tint(float r) { return r < 1. ? mix(SIGHT, MIND, smoothstep(.15, .95, r)) : mix(MIND, BODY, smoothstep(1.05, 1.9, r)); }`

export class Fly extends THREE.Group {
  constructor(d, { every = 1, samples = 22 } = {}) {
    super()
    this.d = d
    const n = d.from.length, cells = d.cells.length / 3
    this.u = { uTime: { value: 0 }, uRest: { value: 1 }, uGlow: { value: 1 }, uEye: { value: new THREE.Vector3() }, uPx: { value: 1 }, uFired: { value: null }, uCell: { value: null } }
    this.times = new Float32Array(TEX * TEX * 4).fill(-99); this.cellTimes = new Float32Array(TEX * TEX).fill(-99)
    const tex = (a, f) => { const t = new THREE.DataTexture(a, TEX, TEX, f, THREE.FloatType); t.needsUpdate = true; return t }
    this.u.uFired.value = this.tex = tex(this.times, THREE.RGBAFormat); this.u.uCell.value = this.cellTex = tex(this.cellTimes, THREE.RedFormat)

    const offs = new Int32Array(n + 1); for (let i = 0; i < n; i++) offs[i + 1] = offs[i] + d.len[i]
    const used = []; for (let i = 0; i < n; i += every) used.push(i)
    const V = used.length * samples, pos = new Float32Array(V * 3), tan = new Int8Array(V * 4), par = new Float32Array(V * 2), reg = new Uint8Array(V * 2)
    const idx = new Uint32Array(used.length * (samples - 1) * 2)
    let seed = 5; const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 | 0, (seed >>> 0) / 4294967296)
    const c = new Float32Array(3 * 60), q = [0, 0, 0], t = [0, 0, 0]
    let v = 0, e = 0
    for (const i of used) {
      const a = d.from[i], b = d.to[i], len = d.len[i], o = offs[i]
      // every fibre keeps its own place inside the bundle, so bundles look combed rather than tangled
      const th = rnd() * 6.283, z = rnd() * 2 - 1, R = .17 * Math.cbrt(rnd()), k = Math.sqrt(1 - z * z), off = [Math.cos(th) * k * R, Math.sin(th) * k * R, z * R]
      let m = 0
      const push = (src, j, w) => { for (let x = 0; x < 3; x++) c[m * 3 + x] = src[j * 3 + x] + off[x] * w; m++ }
      push(d.cells, a, 0); push(d.cells, a, 0); push(d.cells, a, 0)
      for (let j = 0; j < len; j++) push(d.nodes, d.path[o + j], 1)
      push(d.cells, b, 0); push(d.cells, b, 0); push(d.cells, b, 0)
      const ra = d.region[a], rb = d.region[b], own = (.25 + .75 * rnd()) * Math.min(1, Math.max(.22, (len - 2) / 8)) * 255
      for (let s = 0; s < samples; s++) {
        const u = s / (samples - 1), f = u * (m - 3) * .99999, g = f | 0, h = f - g, h2 = h * h, h3 = h2 * h
        const w0 = (1 - 3 * h + 3 * h2 - h3) / 6, w1 = (4 - 6 * h2 + 3 * h3) / 6, w2 = (1 + 3 * h + 3 * h2 - 3 * h3) / 6, w3 = h3 / 6
        const d0 = -(1 - h) * (1 - h) / 2, d1 = (3 * h2 - 4 * h) / 2, d2 = (-3 * h2 + 2 * h + 1) / 2, d3 = h2 / 2
        for (let x = 0; x < 3; x++) {
          const p0 = c[g * 3 + x], p1 = c[g * 3 + 3 + x], p2 = c[g * 3 + 6 + x], p3 = c[g * 3 + 9 + x]
          q[x] = p0 * w0 + p1 * w1 + p2 * w2 + p3 * w3; t[x] = p0 * d0 + p1 * d1 + p2 * d2 + p3 * d3
        }
        const l = Math.hypot(t[0], t[1], t[2]) || 1
        pos.set(q, v * 3); for (let x = 0; x < 3; x++) tan[v * 4 + x] = t[x] / l * 127
        par[v * 2] = i; par[v * 2 + 1] = u; reg[v * 2] = (ra + (rb - ra) * u) * 127; reg[v * 2 + 1] = own
        if (s) { idx[e++] = v - 1; idx[e++] = v }
        v++
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('tan', new THREE.BufferAttribute(tan, 4, true))
    geo.setAttribute('par', new THREE.BufferAttribute(par, 2)); geo.setAttribute('reg', new THREE.BufferAttribute(reg, 2, true)); geo.setIndex(new THREE.BufferAttribute(idx, 1))
    const fibres = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: `${COMMON} attribute vec3 tan; attribute vec2 par, reg; uniform highp sampler2D uFired; varying vec3 vC;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.); vec3 T = normalize(tan), V = normalize(uEye - w.xyz);
        int id = int(par.x + .5); vec4 f = uTime - texelFetch(uFired, ivec2(id & 255, id >> 8), 0);
        float s = par.y, pulse = 0., warm = 0.;
        for (int k = 0; k < 4; k++) {
          float t = f[k]; if (t < 0. || t > 7.) continue;
          float d = t * 1.5 - s; pulse += (d < 0. ? exp(d * 34.) : exp(-d * 7.)) * exp(-t * .9); warm += step(0., d) * exp(-t * .62);
        }
        vec3 tone = tint(reg.x * 2.007);
        // hair-like shading: light catches a fibre across its length
        float turn = uTime * .16; vec3 K = normalize(vec3(sin(turn) * .9, .7, cos(turn) * .55 - .35)), K2 = normalize(vec3(-.8, .35, .5));
        float a = dot(T, normalize(K + V)), b = dot(T, normalize(K2 + V)), df = dot(T, K);
        float silk = pow(max(0., 1. - a * a), 90.) * .85 + pow(max(0., 1. - b * b), 40.) * .07 + sqrt(max(0., 1. - df * df)) * .012;
        float far = length(uEye - w.xyz), near = smoothstep(.4, 2.2, far);
        float ends = smoothstep(0., .22, s) * smoothstep(1., .80, s), boost = mix(2.6, 1., smoothstep(.1, .7, reg.x * 2.007));
        vec3 c = mix(tone * tone, vec3(.9, .9, 1.), .10) * silk * reg.y * reg.y * mix(.10, 1., ends) * uRest * 1.9;
        c += tone * tone * warm * (.07 + .5 * silk) * uGlow * boost;
        c += mix(tone, vec3(1., .90, .74), smoothstep(.75, 1.9, pulse) * .7) * pulse * pulse * 3.6 * uGlow * boost;
        vC = c * near * mix(1., .42, smoothstep(22., 42., far));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.); }'
    }))
    const cg = new THREE.BufferGeometry(), cr = new Uint8Array(cells * 2)
    for (let i = 0; i < cells; i++) { cr[i * 2] = d.region[i] * 127; cr[i * 2 + 1] = d.shade[i] }
    cg.setAttribute('position', new THREE.BufferAttribute(d.cells, 3)); cg.setAttribute('reg', new THREE.BufferAttribute(cr, 2, true))
    const bodies = new THREE.Points(cg, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: `${COMMON} attribute vec2 reg; uniform float uPx; uniform highp sampler2D uCell; varying vec3 vC; varying float vHot, vS, vUp;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.), e = viewMatrix * w;
        float t = uTime - texelFetch(uCell, ivec2(gl_VertexID & 255, gl_VertexID >> 8), 0).r; vHot = t < 0. ? 0. : exp(-t * 2.6);
        float far = length(uEye - w.xyz); vS = reg.y * uRest; vUp = mix(2.4, 1., smoothstep(.1, .7, reg.x * 2.007));
        vC = tint(reg.x * 2.007) * mix(1., .42, smoothstep(22., 42., far)); gl_Position = projectionMatrix * e; gl_PointSize = clamp(uPx * (.022 + vHot * .02) / -e.z, 1., 26.);
      }`,
      fragmentShader: `uniform float uGlow; varying vec3 vC; varying float vHot, vS, vUp; void main() {
        vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard;
        vec3 N = vec3(q.x, -q.y, sqrt(1. - r)); float key = max(0., dot(N, normalize(vec3(-.3, .9, .1))));
        vec3 c = mix(vC * vC, vec3(.8, .88, 1.), .22) * (key * .11 + .004) * vS;
        c += mix(vC, vec3(1., .86, .66), vHot * vHot * .6) * vHot * vHot * 3.4 * uGlow * vUp; gl_FragColor = vec4(c, 1.); }`
    }))
    for (const o of [fibres, bodies]) { o.frustumCulled = false; this.add(o) }
    // lookups: neuron number in the model -> drawn cell -> its fibres
    this.cellOf = new Map(Array.from(d.neuron, (x, i) => [x, i]))
    this.first = new Int32Array(cells).fill(-1); this.next = new Int32Array(n).fill(-1); this.turn = new Uint8Array(n)
    for (const i of used) { this.next[i] = this.first[d.from[i]]; this.first[d.from[i]] = i }
  }
  fire(cell, now) {
    this.cellTimes[cell] = now
    for (let i = this.first[cell]; i >= 0; i = this.next[i]) {
      const k = this.turn[i], last = this.times[i * 4 + (k + 3 & 3)]
      if (now - last < .11) continue
      this.times[i * 4 + k] = now; this.turn[i] = k + 1 & 3
    }
  }
  upload() { this.tex.needsUpdate = this.cellTex.needsUpdate = true }
}
