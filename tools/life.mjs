// Plays real blocks to the fly and counts how often it gets away.
//   python3 tools/blocks.py build/blocks.json && node tools/life.mjs build/blocks.json
// The rule is ours: a block falls from higher the longer it took to arrive, so it lands faster, and a fuller block is bigger.
// Whether the giant fibers fire in time is up to the model.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fall } from './fate.mjs'

const file = isMainThread ? process.argv[2] : workerData.file, blocks = JSON.parse(readFileSync(file)), K = 2.3
if (!isMainThread) {
  const out = []
  for (let i = 1 + workerData.k; i < blocks.length; i += workerData.n) {
    const b = blocks[i], wait = Math.max(1, b.time - blocks[i - 1].time)
    const lv = Math.min(40, K * Math.sqrt(b.weight / 4e6) / Math.sqrt(wait / 600)), az = parseInt(b.hash.slice(-4), 16) / 65535 * 2 - 1
    out.push({ height: b.height, tx: b.tx, wait, lv, ...fall({ lv, az, seed: b.hash }) })
  }
  parentPort.postMessage(out)
} else {
  const n = Math.max(1, availableParallelism() - 2)
  const part = k => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { k, n, file } }).on('message', ok).on('error', no))
  const all = (await Promise.all(Array.from({ length: n }, (_, k) => part(k)))).flat().sort((a, b) => a.height - b.height)
  let run = 0, best = 0
  for (const x of all) {
    if (x.alive) { best = Math.max(best, ++run); continue }
    console.log(`${x.height}: died after ${run} blocks. ${x.tx} transactions, ${x.first === null ? 'never saw it' : `reacted ${x.first.toFixed(1)} ms before impact`}`)
    run = 0
  }
  console.log(`${all.length} blocks, escaped ${all.filter(x => x.alive).length}, longest life ${best}, alive now for ${run}`)
}
