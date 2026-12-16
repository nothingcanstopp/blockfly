// Live block data from mempool.space. Websocket for the block being built, plain requests for the rest.
const API = 'https://mempool.space/api/v1'
const slim = b => ({ height: b.height, hash: b.id, time: b.timestamp * 1000, fees: b.extras.totalFees })

export async function recent() {
  const r = await fetch(API + '/blocks', { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error('mempool.space answered ' + r.status)
  return (await r.json()).map(slim)
}
export function live({ onBlock, onNext }) {
  let wait = 1000
  const open = () => {
    const ws = new WebSocket('wss://mempool.space/api/v1/ws')
    ws.onopen = () => { wait = 1000; ws.send('{"action":"want","data":["blocks"]}'); ws.send('{"track-mempool-block":0}') }
    ws.onmessage = e => {
      const m = JSON.parse(e.data)
      if (m.block) onBlock(slim(m.block))
      const list = m['projected-block-transactions']?.blockTransactions
      if (list?.length) onNext(list.map(t => Array.isArray(t) ? [t[2], t[4] || t[1] / t[2]] : [t.vsize, t.rate]))
    }
    ws.onclose = () => { setTimeout(open, wait); wait = Math.min(wait * 2, 60000) }
  }
  open()
}

// Squarified treemap: areas in, rectangles [x, y, w, h] out, in the order given (largest first).
export function treemap(areas, W, H) {
  const k = W * H / areas.reduce((a, b) => a + b, 0), out = []
  let x = 0, y = 0, w = W, h = H, i = 0
  while (i < areas.length) {
    const side = Math.min(w, h)
    let sum = 0, j = i, worst = Infinity
    while (j < areas.length) {
      const s = sum + areas[j] * k, r = Math.max(side * side * areas[i] * k / (s * s), s * s / (side * side * areas[j] * k))
      if (r > worst) break
      worst = r; sum = s; j++
    }
    const thick = sum / side
    for (let at = 0; i < j; i++) {
      const len = areas[i] * k / thick
      out.push(w >= h ? [x, y + at, thick, len] : [x + at, y, len, thick]); at += len
    }
    if (w >= h) { x += thick; w -= thick } else { y += thick; h -= thick }
  }
  return out
}
