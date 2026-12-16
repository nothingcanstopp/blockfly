// Live blocks and payments from mempool.space. Websocket for what is happening now, plain requests for the rest.
const API = 'https://mempool.space/api/v1'
const slim = b => ({ height: b.height, hash: b.id, time: b.timestamp * 1000, fees: b.extras.totalFees })

export async function recent() {
  const r = await fetch(API + '/blocks', { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error('mempool.space answered ' + r.status)
  return (await r.json()).map(slim)
}

// Money sent to the fly. Etchy pays out the token's trading fees from one address, anything else came from a person.
const FLY = 'bc1qct3crws32kwc270far8m94q480zfye0sc7u55n', ETCHY = 'bc1pge0tgdp5c9wmjlq3ge694fne4jterr773u9amv0m4jum2cxa255s3r7k2j'
function payment(tx) {
  const from = tx.vin.map(v => v.prevout?.scriptpubkey_address), sats = tx.vout.reduce((a, o) => a + (o.scriptpubkey_address === FLY ? o.value : 0), 0)
  if (!sats || from.includes(FLY)) return null
  return { id: tx.txid, sats, fees: from.includes(ETCHY), time: (tx.status?.block_time || tx.firstSeen || Date.now() / 1000) * 1000 }
}
export async function payments() {
  const from = host => fetch(`https://${host}/api/address/${FLY}/txs`, { signal: AbortSignal.timeout(8000) }).then(r => { if (!r.ok) throw new Error(`${host} answered ${r.status}`); return r.json() })
  return (await from('mempool.space').catch(() => from('blockstream.info'))).map(payment).filter(Boolean)
}
export function live({ onBlock, onNext, onPay, onOpen }) {
  let wait = 1000
  const open = () => {
    const ws = new WebSocket('wss://mempool.space/api/v1/ws')
    ws.onopen = () => { wait = 1000; ws.send('{"action":"want","data":["blocks"]}'); ws.send('{"track-mempool-block":0}'); ws.send(`{"track-address":"${FLY}"}`); onOpen() }
    ws.onmessage = e => {
      const m = JSON.parse(e.data)
      if (m.block) onBlock(slim(m.block))
      const paid = [...m['address-transactions'] || [], ...m['block-transactions'] || []].map(payment).filter(Boolean)
      if (paid.length) onPay(paid)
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
