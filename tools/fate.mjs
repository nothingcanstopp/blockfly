// Does the fly get away? A block falls at it, its eyes report the growing shadow, and the brain model either
// fires a giant fiber in time or does not. Shared by the sweeps below and, later, by the site.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { parse, Brain, seeded } from '../public/brain.js'
const raw = gunzipSync(readFileSync(new URL('../public/fly.bin.gz', import.meta.url)))
export const g = parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const brain = new Brain(g), by = (name, side) => [...g.type.keys()].filter(i => g.types[g.type[i]] === name && g.side[i] === side)
const LC4 = [0, by('LC4', 1), by('LC4', 2)], LPLC2 = [0, by('LPLC2', 1), by('LPLC2', 2)], GF = new Set([...by('DNp01', 1), ...by('DNp01', 2)]), dn = g.classes.indexOf('descending_neuron')
export const REACT = 6          // ms from a giant fiber spike to the feet leaving the ground
const PEAK = 170                // Hz, fastest a detector is allowed to fire
// lv: size / speed in ms, the measure used in looming experiments. az: -1 left eye only, 0 both, 1 right eye only.
export function fall({ lv, az = 0, seed, peak = PEAK, from = 10 }) {
  brain.reset()
  const r = seeded(seed), rad = Math.PI / 180, T = lv / Math.tan(from / 2 * rad), start = Math.min(T, 400)
  const eye = [0, Math.min(1, 1 - az), Math.min(1, 1 + az)], spikes = [0, 0, 0]; let first = null, side = 0, L = 0, R = 0, total = 0
  for (let k = 0, z = Math.floor(start / .2); k < z; k++) {
    const left = start - k * .2, half = Math.atan(lv / left), size = 2 * half / rad            // degrees
    const speed = 2 * lv / (left * left + lv * lv) / rad * 1000                                // degrees per second
    const a = peak * Math.min(1, speed / 2000) * .0002, b = peak * Math.exp(-(((size - 60) / 35) ** 2)) * .0002, force = []
    for (const s of [1, 2]) { for (const i of LC4[s]) if (r() < a * eye[s]) force.push(i); for (const i of LPLC2[s]) if (r() < b * eye[s]) force.push(i) }
    const f = brain.step(force); total += f
    for (let q = 0; q < f; q++) { const i = brain.fired[q]; if (GF.has(i)) { spikes[g.side[i]]++; if (first === null) { first = left; side = g.side[i] } } else if (g.cls[i] === dn) g.side[i] === 1 ? L++ : R++ }
  }
  return { first, side, spikes: spikes.slice(1), alive: first !== null && first >= REACT, L, R, total, start }
}
