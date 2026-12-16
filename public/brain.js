// Leaky integrate-and-fire model of the male fruit fly nervous system (Shiu et al. 2024 parameters).
// Only neurons that are awake get updated, so a silent brain costs nothing.
const V_TH = 7, T_MBR = 20, TAU = 5, DT = 0.2, REFR = 11, DELAY = 9, W_SYN = 0.275
// exp(-DT/T_MBR) and exp(-DT/TAU), written out because Math.exp may differ in the last digit between browsers
const E_M = 0.9900498337491681, E_S = 0.9607894391523232, K = TAU / (T_MBR - TAU) * (E_M - E_S)

export async function load(url, onProgress) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  const total = +res.headers.get('content-length') || 0
  let got = 0
  const counted = res.body.pipeThrough(new TransformStream({
    transform(chunk, c) { got += chunk.length; if (total && onProgress) onProgress(got / total); c.enqueue(chunk) }
  }))
  return parse(await new Response(counted.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

export function parse(buf) {
  const len = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)))
  const s = {}
  let at = 4 + len
  for (const [name, size] of head.sections) { s[name] = new Uint8Array(buf.slice(at, at + size)); at += size }
  const varints = (bytes, count) => {
    const out = new Int32Array(count)
    let p = 0
    for (let i = 0; i < count; i++) {
      let b = bytes[p++], v = b & 127, sh = 7
      while (b & 128) { b = bytes[p++]; v |= (b & 127) << sh; sh += 7 }
      out[i] = v
    }
    return out
  }
  const { n, edges } = head
  const deg = varints(s.deg, n), target = varints(s.gap, edges), syn = varints(s.syn, edges)
  const sign = new Int8Array(s.sign.buffer), start = new Int32Array(n + 1), weight = new Float32Array(edges)
  for (let i = 0; i < n; i++) {
    const a = start[i], b = start[i + 1] = a + deg[i]
    for (let e = a; e < b; e++) {
      if (e > a) target[e] += target[e - 1]
      weight[e] = syn[e] * sign[i] * W_SYN
    }
  }
  return { ...head, start, target, weight, pos: new Uint16Array(s.pos.buffer), shade: s.shade, type: new Uint16Array(s.type.buffer), cls: s.cls, side: s.side }
}

export class Brain {
  constructor(g) {
    this.g = g
    const n = g.n
    this.u = new Float32Array(n); this.s = new Float32Array(n); this.refr = new Uint8Array(n)
    this.awake = new Int32Array(n); this.isAwake = new Uint8Array(n)
    this.slots = Array.from({ length: DELAY + 1 }, () => ({ add: new Float32Array(n), mark: new Uint8Array(n), list: new Int32Array(n), len: 0 }))
    this.fired = new Int32Array(n)
    this.reset()
  }
  reset() {
    this.u.fill(0); this.s.fill(0); this.refr.fill(0); this.isAwake.fill(0); this.count = 0; this.at = 0
    for (const q of this.slots) { q.add.fill(0); q.mark.fill(0); q.len = 0 }
  }
  wake(i) { if (!this.isAwake[i]) { this.isAwake[i] = 1; this.awake[this.count++] = i } }
  // One 0.2 ms step. `force` lists neurons made to spike now. Returns how many fired; their indices are in this.fired.
  step(force) {
    const { u, s, refr, awake, isAwake, fired } = this, { start, target, weight } = this.g
    const q = this.slots[this.at]
    for (let k = 0; k < q.len; k++) { const i = q.list[k]; s[i] += q.add[i]; q.add[i] = 0; q.mark[i] = 0; this.wake(i) }
    q.len = 0
    let kept = 0
    for (let k = 0; k < this.count; k++) {
      const i = awake[k]
      if (refr[i] > 0) refr[i]--
      else {
        u[i] = u[i] * E_M + s[i] * K; s[i] *= E_S
        if (Math.abs(u[i]) < 1e-4 && Math.abs(s[i]) < 1e-4) { u[i] = 0; s[i] = 0; isAwake[i] = 0; continue }
      }
      awake[kept++] = i
    }
    this.count = kept
    if (force) for (const i of force) { this.wake(i); if (refr[i] === 0) u[i] = V_TH + 1 }
    const out = this.slots[(this.at + DELAY) % (DELAY + 1)]
    let f = 0
    for (let k = 0; k < this.count; k++) {
      const i = awake[k]
      if (refr[i] !== 0 || u[i] <= V_TH) continue
      fired[f++] = i; u[i] = 0; s[i] = 0; refr[i] = REFR
      for (let e = start[i], z = start[i + 1]; e < z; e++) {
        const j = target[e]
        if (!out.mark[j]) { out.mark[j] = 1; out.list[out.len++] = j }
        out.add[j] += weight[e]
      }
    }
    this.at = (this.at + 1) % (DELAY + 1)
    return f
  }
}

// Small seeded generator so that the same block always produces the same run.
export function seeded(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
