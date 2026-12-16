import { load, Brain, seeded } from './brain.js'

let g, brain, dnClass, receptors
const byType = new Map()
const cells = (name, side) => (byType.get(name) || []).filter(i => !side || g.side[i] === side)

async function init() {
  g = await load('fly.bin.gz', p => postMessage({ kind: 'progress', p }))
  g.type.forEach((t, i) => { const k = g.types[t]; byType.has(k) ? byType.get(k).push(i) : byType.set(k, [i]) })
  receptors = [...byType.keys()].filter(k => k.startsWith('ORN_'))
  dnClass = g.classes.indexOf('descending_neuron')
  brain = new Brain(g)
  // strongest outgoing connection of every neuron, used to draw the fibres
  const link = new Int32Array(g.n).fill(-1)
  for (let i = 0; i < g.n; i++) {
    let best = 0
    for (let e = g.start[i]; e < g.start[i + 1]; e++) { const w = Math.abs(g.weight[e]); if (w > best && g.target[e] !== i) { best = w; link[i] = g.target[e] } }
  }
  const { n, edges, types, classes, posScale, pos, shade, type, cls, side } = g
  postMessage({ kind: 'ready', n, edges, types, classes, posScale, pos, shade, type, cls, side, link, eye: [cells('LC4', 1), cells('LC4', 2)], giant: cells('DNp01') })
}

// Runs `ms` of brain time and returns which neurons fired in each millisecond.
function run(ms, force) {
  brain.reset()
  const frames = [], seen = new Uint8Array(g.n), giant = new Set(cells('DNp01')), mouth = new Set(cells('MN9')), pump = new Set([...cells('MN11D'), ...cells('MN11V')])
  let spikes = 0, neurons = 0, giantSides = 0, left = 0, right = 0, reach = 0, gulp = 0
  for (let t = 0; t < ms; t++) {
    const now = []
    for (let k = 0; k < 5; k++) {
      const f = brain.step(force(t))
      for (let q = 0; q < f; q++) {
        const i = brain.fired[q]
        now.push(i); spikes++
        if (!seen[i]) { seen[i] = 1; neurons++ }
        if (giant.has(i)) giantSides |= g.side[i]
        else if (mouth.has(i)) reach++
        else if (pump.has(i)) gulp++
        if (g.cls[i] === dnClass) g.side[i] === 1 ? left++ : g.side[i] === 2 && right++
      }
    }
    frames.push(Int32Array.from(now))
  }
  return { frames, spikes, neurons, giantSides, left, right, reach, gulp }
}

const jobs = {
  // Something dark grows on one or both eyes: the looming detectors LC4 and LPLC2 fire faster and faster.
  loom({ side, seed }) {
    const r = seeded(seed), list = [...cells('LC4', side), ...cells('LPLC2', side)]
    return run(150, t => { const p = Math.min(1, t / 70) ** 2 * 170 * .0002; return list.filter(() => r() < p) })
  },
  // The block hash picks 6 of the 53 smell receptor types. The fly's answer is the side it turns to.
  smell({ hash }) {
    const r = seeded(hash), pool = [...receptors], list = []
    for (let k = 0; k < 6; k++) list.push(...cells(pool.splice(r() * pool.length | 0, 1)[0]))
    const out = run(150, () => list.filter(() => r() < 80 * .0002))
    return { ...out, more: out.right / (out.left + out.right) > .5555 }
  },
  // The taste cells on its mouth that answer to sugar (LB3b and LB3c in Tastekin et al. 2026). A bigger payment tastes sweeter.
  taste({ seed, sats }) {
    const r = seeded(seed), list = [...cells('LB3b'), ...cells('LB3c')], hz = Math.min(160, Math.max(40, 40 + 30 * Math.log10(sats / 1000)))
    return run(150, () => list.filter(() => r() < hz * .0002))
  },
  poke({ id }) {
    const group = cells(g.types[g.type[id]], g.side[id] || 0).slice(0, 120), r = seeded('' + id)
    return { ...run(90, t => t < 45 ? group.filter(() => r() < 150 * .0002) : null), name: g.types[g.type[id]], group: group.length }
  }
}

onmessage = ({ data }) => {
  const out = jobs[data.job](data)
  if (data.quiet) delete out.frames
  postMessage({ kind: 'done', id: data.call, ...out }, out.frames ? out.frames.map(f => f.buffer) : [])
}
init().catch(e => postMessage({ kind: 'failed', why: e.message }))
