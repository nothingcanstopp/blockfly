// Records the opening: a shadow grows on both eyes for 150 ms. Writes the neurons that fired in each millisecond.
import { writeFileSync } from 'node:fs'
import { g } from './fate.mjs'
import { Brain, seeded } from '../public/brain.js'
const brain = new Brain(g), r = seeded('opening'), eyes = [...g.type.keys()].filter(i => ['LC4', 'LPLC2'].includes(g.types[g.type[i]])), frames = []
for (let t = 0; t < 150; t++) {
  const p = Math.min(1, t / 70) ** 2 * 170 * .0002, fired = new Set()
  for (let k = 0; k < 5; k++) { const f = brain.step(eyes.filter(() => r() < p)); for (let q = 0; q < f; q++) fired.add(brain.fired[q]) }
  frames.push([...fired])
}
writeFileSync(process.argv[2], JSON.stringify(frames))
