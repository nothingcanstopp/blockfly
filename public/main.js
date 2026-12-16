import * as THREE from 'three'
import { recent, payments, live, treemap } from './blocks.js'
import { Fly, fetchStrands } from './fly.js'
import { Post } from './post.js'

const $ = id => document.getElementById(id)
const num = n => n.toLocaleString('en-US')
const btc = sats => (sats / 1e8).toFixed(4)
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const small = innerWidth <= 860
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const ease = x => x * x * (3 - 2 * x)
const pause = ms => new Promise(r => setTimeout(r, ms))

// ---------------------------------------------------------------- scene
const canvas = $('room')
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
renderer.outputColorSpace = THREE.LinearSRGBColorSpace
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, .05, 200), post = new Post(renderer)
const glow = { value: 0 }, glowAt = { value: new THREE.Vector3(0, .5, 0) }

// one soft light far behind the brain
const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: { uMid: { value: new THREE.Vector2(.5, .6) }, uAspect: { value: 1 }, uGlow: glow },
  vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 1., 1.); }',
  fragmentShader: `varying vec2 v; uniform vec2 uMid; uniform float uAspect, uGlow; void main() {
    vec2 p = (v - uMid) * vec2(uAspect, 1.15); float d = dot(p, p);
    gl_FragColor = vec4(vec3(.0016, .0022, .0032) + vec3(.0030, .0075, .0155) * exp(-d * 3.6) + vec3(.034, .009, .002) * exp(-d * 6.) * uGlow, 1.); }`
}))
back.frustumCulled = false; back.renderOrder = -1; scene.add(back)

// The next block: one tile per waiting transaction. Area is size, depth is fee rate.
const SLAB = { w: 12.5, d: 8, z: -.9 }, slab = new THREE.Group(); scene.add(slab)
const stone = new THREE.ShaderMaterial({
  uniforms: { uGlow: glow, uAt: glowAt, uShow: { value: 1 } },
  vertexShader: `attribute float rate; varying vec3 vN, vP; varying float vR; void main() {
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vP = w.xyz; vN = normal; vR = rate; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `varying vec3 vN, vP; varying float vR; uniform float uGlow, uShow; uniform vec3 uAt; void main() {
    vec3 V = normalize(cameraPosition - vP), N = normalize(vN), L = uAt - vP, R = reflect(-V, N); float d = length(L); L /= d;
    // polished stone: almost no colour of its own, it mirrors the brain (gold middle, blue eyes)
    vec3 q = vP + R * max(0., dot(uAt - vP, R)), e = (q - uAt) / vec3(5.2, 2.9, 2.6);
    float seen = exp(-dot(e, e) * 1.1) * step(0., dot(uAt - vP, R));
    vec3 mirror = mix(vec3(1., .40, .10), vec3(.10, .26, .9), smoothstep(2.4, 4.2, abs(q.x)));
    vec3 c = mirror * seen * (.075 + uGlow * .56) * (.25 + vR * 1.1);
    c += vec3(1., .36, .10) * uGlow * max(0., dot(N, L)) * .16 / (1. + d * d * .12);
    c += vec3(.030, .055, .10) * pow(1. - abs(dot(V, N)), 5.) * .55;
    c += vec3(.0050, .0085, .0150) * (.35 + vR * .4 + max(0., dot(N, normalize(vec3(-.6, -.35, .7)))));
    gl_FragColor = vec4(c * uShow, 1.); }`
})
let tiles
function buildSlab(txs) {
  const list = txs.filter(t => t[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, small ? 1800 : 5000)
  if (!list.length) return
  const rects = treemap(list.map(t => t[0]), SLAB.w, SLAB.d), geo = new THREE.BoxGeometry(1, 1, 1), m = new THREE.Matrix4()
  const r = Float32Array.from(list, t => Math.min(1, Math.log2(1 + Math.max(0, t[1])) / 5))
  geo.setAttribute('rate', new THREE.InstancedBufferAttribute(r, 1))
  const mesh = new THREE.InstancedMesh(geo, stone, list.length)
  rects.forEach(([x, y, w, d], i) => {
    const deep = .5 + r[i] * .5, g = Math.min(.03, Math.min(w, d) * .1)
    mesh.setMatrixAt(i, m.makeScale(Math.max(w - g, .004), deep, Math.max(d - g, .004)).setPosition(x + w / 2 - SLAB.w / 2, 1 - deep / 2, y + d / 2 - SLAB.d / 2))
  })
  mesh.frustumCulled = false
  if (tiles) { slab.remove(tiles); tiles.geometry.dispose(); tiles.dispose() }
  slab.add(tiles = mesh)
}

// ---------------------------------------------------------------- camera: one shot per section
// p: where the camera is, t: what it looks at, s: how far the picture moves right and up, as a share of the screen
const SHOTS = small ? [
  { p: [-16, -7, 37], t: [0, .2, -2.4], s: [0, .17] },
  { p: [9.5, 1.5, 15], t: [3.2, .2, -.4], s: [0, .2] },
  { p: [-3.5, 2.2, 19], t: [0, .2, -1], s: [0, .2] },
  { p: [26, 5, 10], t: [0, -2, -5.6], s: [0, .2] },
  { p: [0, 1.5, 43], t: [0, 0, -2], s: [0, .18] },
  { p: [-9, -6, 27], t: [0, -.9, -1.8], s: [0, .18] }
] : [
  { p: [-10.5, -4.4, 20.4], t: [0, .5, -2.2], s: [0, .12] },
  { p: [10.5, .8, 7.2], t: [3.4, .2, -.4], s: [.27, 0] },
  { p: [-2.4, 1.6, 9.6], t: [0, .3, -.8], s: [-.2, 0] },
  { p: [19, 3.6, 4], t: [0, -1.6, -5.4], s: [.235, 0] },
  { p: [0, 1.2, 25], t: [0, -.2, -2], s: [-.22, 0] },
  { p: [-6.6, -4.4, 15.4], t: [0, -.35, -1.8], s: [.2, 0] }
]
const OPEN = { p: [4.6, .55, 4.1], t: [1.2, .35, -1.2], s: [0, .02] }
const va = new THREE.Vector3(), vb = new THREE.Vector3(), eye = new THREE.Vector3(), aimAt = new THREE.Vector3()
function mixShot(a, b, k, out) {
  // travel around the brain, not through it
  va.fromArray(a.p).sub(vb.fromArray(a.t)); const la = va.length(); va.normalize()
  eye.fromArray(b.p).sub(vb.fromArray(b.t)); const lb = eye.length(); eye.normalize()
  va.lerp(eye, k).normalize().multiplyScalar(Math.exp(Math.log(la) * (1 - k) + Math.log(lb) * k))
  const t = a.t.map((x, i) => x + (b.t[i] - x) * k)
  out.s = a.s.map((x, i) => x + (b.s[i] - x) * k); out.p = [va.x + t[0], va.y + t[1], va.z + t[2]]; out.t = t
}
let W = 1, H = 1, stops = []
function resize() {
  W = innerWidth; H = innerHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 2 : 1.5)); renderer.setSize(W, H, false)
  post.size(canvas.width, canvas.height)
  camera.aspect = W / H; back.material.uniforms.uAspect.value = W / H
  if (fly) fly.u.uPx.value = canvas.height / (2 * Math.tan(camera.fov * Math.PI / 360))
  stops = [...document.querySelectorAll('main section')].map(s => s.offsetTop + s.offsetHeight / 2 - H / 2)
}

// ---------------------------------------------------------------- the fly
let fly, info, clock = 0, born = 0, show = null, energy = 0, calls = 0
const worker = new Worker('worker.js', { type: 'module' }), waiting = new Map()
const ask = job => new Promise(done => { const call = ++calls; waiting.set(call, done); worker.postMessage({ ...job, call }) })
worker.onmessage = ({ data }) => {
  if (data.kind === 'progress') $('drop').textContent = `Waking the brain, ${Math.round(data.p * 100)}%`
  else if (data.kind === 'failed') $('drop').textContent = 'The brain did not load'
  else if (data.kind === 'ready') { info = data; $('drop').textContent = 'Drop the block'; $('drop').disabled = state.busy; judge(); menu() }
  else { waiting.get(data.id)(data); waiting.delete(data.id) }
}

// Slowed down enough to follow: the first 30 ms of brain time, when only the eyes know, play slowest.
const reached = s => { const ms = s * 1000; return ms < 1350 ? ms / 45 : 30 + (ms - 1350) / 23 }
const play = (frames, drawn) => new Promise(done => { show = { frames, drawn, from: clock, at: 0, done } })
function advance() {
  if (!show) return
  const due = Math.min(show.frames.length, Math.floor(reached(clock - show.from)))
  if (due <= show.at) return
  let n = 0
  for (; show.at < due; show.at++) for (const i of show.frames[show.at]) {
    const c = show.drawn ? i : fly.cellOf.get(i)
    n++; if (c !== undefined) fly.fire(c, clock)
  }
  fly.upload(); energy = Math.min(1, energy + n / (show.drawn ? 3600 : 7000)); crackle(n)
  if (show.at >= show.frames.length) { const s = show; show = null; s.done() }
}

// ---------------------------------------------------------------- the block
const LOW = 3.3
const state = { mode: 'hang', y: 13, x: 0, v: 0, blocks: [], busy: false, quiet: 0 }
const age = () => state.blocks.length ? Math.max(0, (Date.now() - state.blocks[0].time) / 1000) : 120
const home = () => 4.6 + 1.2 * Math.exp(-age() / 600)
const plain = $('story').textContent
let storyTimer
function tell(text, hold = 10000) {
  clearTimeout(storyTimer); $('story').textContent = text
  storyTimer = setTimeout(() => { $('story').textContent = plain }, hold)
}
async function drop(block) {
  if (!fly || !info || state.busy) return
  hush(); state.busy = true; state.mode = 'fall'; state.v = state.y < LOW + 1 ? -9 : 0; $('drop').disabled = true
  const side = Math.abs(state.x) < 1.6 ? 0 : state.x > 0 ? 1 : 2
  const run = await ask({ job: 'loom', side, seed: block ? block.hash : 'hand' + Math.random() })
  await play(run.frames); await pause(900)
  const g = run.giantSides, jump = g ? `${g === 3 ? 'Both giant fibers' : `The ${g === 1 ? 'left' : 'right'} giant fiber`} fired. In a living fly, that means jump.` : 'The giant fibers stayed quiet, so it would have sat still.'
  tell(`${block ? `Block ${num(block.height)} landed. ` : ''}${side ? `Its ${side === 1 ? 'left' : 'right'} eye saw it. ` : ''}${num(run.neurons)} neurons fired in ${run.frames.length / 1000} seconds. ${jump}`)
  state.mode = 'rise'; state.busy = false; state.quiet = clock; $('drop').disabled = false
}
$('drop').onclick = () => drop()

// the opening, and later the idle loop, replay a recorded reaction
let idle = 0, idling = false
async function replay() {
  const id = ++idle; idling = true; state.mode = 'fall'; state.v = 0
  await pause(born === clock ? 0 : 260); if (id !== idle) return
  await play(fly.d.record, true); if (id !== idle) return
  await pause(600); if (id !== idle) return
  state.mode = 'rise'; idling = false; state.quiet = clock
}
function hush() {
  // the visitor did something: give way at once
  if (!idling) return
  idle++; idling = false; state.mode = 'rise'
  if (show) { const s = show; show = null; s.done() }
}

// ---------------------------------------------------------------- pointer: hold the block, poke the brain
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), hit = new THREE.Vector3(), box = new THREE.Box3(), plane = new THREE.Plane(), mvp = new THREE.Matrix4()
const aim = e => { mouse.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); ray.setFromCamera(mouse, camera) }
const overSlab = () => {
  if (scrollY > H * .5) return false
  box.min.set(state.x - SLAB.w / 2, state.y, SLAB.z - SLAB.d / 2); box.max.set(state.x + SLAB.w / 2, state.y + 1, SLAB.z + SLAB.d / 2)
  return ray.ray.intersectsBox(box)
}
function nearest(reach) {
  if (!fly) return -1
  const m = mvp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements, p = fly.d.cells, rx = reach / W * 2, ry = reach / H * 2
  let best = -1, depth = Infinity
  for (let i = 0, a = 0; a < p.length; i++, a += 3) {
    const w = m[3] * p[a] + m[7] * p[a + 1] + m[11] * p[a + 2] + m[15]
    if (w >= depth || w < .5) continue
    if (Math.abs((m[0] * p[a] + m[4] * p[a + 1] + m[8] * p[a + 2] + m[12]) / w - mouse.x) < rx && Math.abs((m[1] * p[a] + m[5] * p[a + 1] + m[9] * p[a + 2] + m[13]) / w - mouse.y) < ry) { best = i; depth = w }
  }
  return best
}
let grip = null, lastHover = 0
canvas.addEventListener('pointerdown', e => {
  aim(e); if (state.busy || !info) return
  if (overSlab()) {
    hush(); ray.ray.intersectBox(box, hit); plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(va).negate(), hit)
    grip = { dx: state.x - hit.x, dy: state.y - hit.y }; state.mode = 'held'; canvas.setPointerCapture(e.pointerId); canvas.className = 'held'
  } else { const i = nearest(9); if (i >= 0) { hush(); poke(i) } }
})
canvas.addEventListener('pointermove', e => {
  aim(e); if (e.pointerType === 'mouse') { state.lookX = mouse.x; state.lookY = mouse.y }
  if (grip) { if (ray.ray.intersectPlane(plane, hit)) { state.x = clamp(hit.x + grip.dx, -5, 5); state.y = clamp(hit.y + grip.dy, LOW + .2, 8) } }
  else if (e.pointerType === 'mouse' && performance.now() - lastHover > 80) { lastHover = performance.now(); canvas.className = state.busy ? '' : overSlab() ? 'grab' : nearest(6) >= 0 ? 'poke' : '' }
})
const letGo = () => { if (!grip) return; grip = null; canvas.className = ''; state.mode = 'hang'; drop() }
canvas.addEventListener('pointerup', letGo); canvas.addEventListener('pointercancel', letGo)
canvas.addEventListener('touchstart', e => { aim(e.touches[0]); if (!state.busy && overSlab()) e.preventDefault() }, { passive: false })

const KIND = { ol_sensory: 'light sensor', ol_intrinsic: 'vision cell', visual_projection: 'vision relay', visual_centrifugal: 'vision feedback cell', cb_intrinsic: 'central brain cell', cb_sensory: 'head sensor', vnc_sensory: 'body sensor', vnc_intrinsic: 'nerve cord cell', vnc_motor: 'motor neuron', cb_motor: 'motor neuron', descending_neuron: 'command cell', ascending_neuron: 'body report cell' }
async function poke(cell) {
  state.busy = true
  const id = fly.d.neuron[cell], kind = KIND[info.classes[info.cls[id]]] || 'neuron', run = await ask({ job: 'poke', id })
  await play(run.frames)
  const answered = run.neurons - run.group
  tell(`You poked ${run.group > 1 ? `${run.group} ${kind}s` : `one ${kind}`}. ${answered > 0 ? `${num(answered)} other neurons answered.` : 'Nothing else answered.'}`)
  state.busy = false; state.quiet = clock
}

// ---------------------------------------------------------------- feeding: a payment tastes like sugar
const meals = [], plate = []
let stocked = false, noting
const coins = m => (m.sats < 1e5 ? (m.sats / 1e8).toFixed(8).replace(/0+$/, '') : btc(m.sats)) + ' BTC'
const ago = t => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} days ago` }
const onStage = () => scrollY < stops.at(-1) + H * .6
function menu() {
  const m = meals[0]; if (!m) return
  const last = `Last meal: ${coins(m)}${m.fees ? ' in trading fees' : ''}, ${ago(m.time)}.`
  if (!noting) $('meal').textContent = last
  $('fed').textContent = plate.length ? `${coins(plate[0])} just arrived. ` : last + ' '
  $('watch').textContent = plate.length ? 'Watch the fly eat' : 'Watch it again'
  $('again').disabled = !info || state.busy; $('watch').hidden = false
}
function note(text) { clearTimeout(noting); $('meal').textContent = text; noting = setTimeout(() => { noting = 0; menu() }, 12000) }
function served(list) {
  const fresh = list.filter(m => !meals.some(x => x.id === m.id))
  meals.push(...fresh); meals.sort((a, b) => b.time - a.time)
  // payments that were there before the visitor came are history, not dinner
  if (stocked) { plate.push(...fresh.filter(m => Date.now() - m.time < 36e5)); if (plate.length) dinner() }
  menu()
}
let eating = false
async function dinner() {
  if (eating) return
  eating = true
  while (plate.length) {
    while (state.busy || state.mode === 'held' || !info || !fly || !onStage()) await pause(250)
    await eat(plate.shift(), true)
  }
  eating = false
}
async function eat(m, now) {
  hush(); state.busy = true; $('drop').disabled = true; menu()
  const what = coins(m) + (m.fees ? ' in trading fees' : '')
  if (now) { tell(`${what} just landed. The fly tastes sugar.`, 20000); note(`${what} just landed. The fly tastes sugar.`) }
  const run = await ask({ job: 'taste', seed: m.id, sats: m.sats })
  await play(run.frames); await pause(500)
  const did = run.reach && run.gulp ? 'The neurons that stretch out its mouth and pump food in both fired.' : run.reach ? 'The neurons that stretch out its mouth fired.' : 'Its mouth stayed shut.'
  const text = `${what} tasted like sugar. ${did} ${num(run.neurons)} neurons joined in.`
  if (now) tell(text, 14000)
  note(text); state.busy = false; state.quiet = clock; $('drop').disabled = false; menu()
}
$('again').onclick = () => { if (fly && info && !state.busy && meals.length) eat(meals[0]) }
$('watch').onclick = () => {
  $('feed').scrollIntoView({ behavior: calm ? 'instant' : 'smooth', block: 'center' })
  if (!plate.length) setTimeout(() => $('again').click(), calm ? 0 : 1200)
}
const pantry = () => payments().then(list => { served(list); stocked = true }).catch(() => {})
setInterval(menu, 20000); setInterval(pantry, 60000)   // in case the socket missed one

// ---------------------------------------------------------------- guess against the fly
const store = { get: () => { try { return JSON.parse(localStorage.fly) } catch { return null } }, set: v => { try { localStorage.fly = JSON.stringify(v) } catch {} } }
const me = { right: 0, total: 0, bet: null, ...store.get() }, past = { right: 0, total: 0 }
let call = null, judging = false
const smell = hash => ask({ job: 'smell', hash, quiet: true }).then(r => r.more)
async function judge() {
  // its call on the next block first, then what it would have said about the ones we can check
  if (!info || judging || state.blocks.length < 2) return
  judging = true
  const b = state.blocks.slice(0, 13)
  call = { for: b[0].height + 1, more: await smell(b[0].hash) }
  for (let i = b.length - 1; i > 0; i--) { const more = await smell(b[i].hash); past.total++; if (more === b[i - 1].fees > b[i].fees) past.right++; score() }
  bet()
}
function score() {
  $('record').textContent = (me.total ? `You: ${me.right} of ${me.total} right. ` : '') + (past.total ? `The fly: ${past.right} of its last ${past.total}.` : '')
}
function bet() {
  const last = state.blocks[0]; if (!last) return
  if (me.bet && me.bet.height <= last.height) settle()
  const b = me.bet, word = m => m ? 'more' : 'less'
  for (const x of $('choice').children) { x.disabled = !!b; x.classList.toggle('mine', !!b && b.more === (x.dataset.more === '1')) }
  $('ask').textContent = b ? `You said ${word(b.more)}. ${call ? `The fly says ${word(call.more)}${call.more === b.more ? ' too' : ''}.` : 'The fly is still thinking.'} Block ${num(b.height)} decides.`
    : `Block ${num(last.height)} ${last.fees ? `paid miners ${btc(last.fees)} BTC in fees` : 'was empty, so it paid no fees'}. Will the next one pay more?`
  score()
}
function settle() {
  const b = me.bet, now = state.blocks.find(x => x.height === b.height), was = state.blocks.find(x => x.height === b.height - 1)
  if (now && was) { me.total++; if (b.more === now.fees > was.fees) me.right++ }
  me.bet = null; store.set(me)
}
$('choice').onclick = e => {
  const x = e.target.closest('button'); if (!x || me.bet || !state.blocks.length) return
  me.bet = { height: state.blocks[0].height + 1, more: x.dataset.more === '1' }; store.set(me); bet()
}

// ---------------------------------------------------------------- blocks
async function landed(block) {
  const last = state.blocks[0]
  if (last && block.height <= last.height) return
  if (last && block.height > last.height + 1) state.blocks = await recent(); else state.blocks.unshift(block)
  if (last && call?.for === block.height) { past.total++; if (call.more === block.fees > last.fees) past.right++ }
  const mine = last && me.bet?.height === block.height ? me.bet.more === block.fees > last.fees : null
  call = null; bet()
  for (let k = 0; k < 40 && (state.busy || !info); k++) await pause(250)
  await drop(block)
  if (mine !== null) tell(`Block ${num(block.height)} paid ${btc(block.fees)} BTC, ${block.fees > last.fees ? 'more' : 'less'} than the one before. You were ${mine ? 'right' : 'wrong'}.`, 14000)
  if (info) { call = { for: block.height + 1, more: await smell(block.hash) }; bet() }
}
async function connect() {
  try { state.blocks = await recent(); bet(); judge() } catch { $('since').textContent = 'No block data, retrying'; return setTimeout(connect, 15000) }
}
setInterval(() => {
  const b = state.blocks[0]; if (!b) return
  const m = Math.floor(age() / 60)
  $('since').textContent = `Block ${num(b.height)}, ${m < 1 ? 'just now' : m + ' min ago'}`
}, 1000)

// ---------------------------------------------------------------- sound: spikes as a lab amplifier plays them
let audio = null
$('sound').onclick = () => {
  if (audio) { audio.ctx.close(); audio = null } else {
    const ctx = new AudioContext(), buf = ctx.createBuffer(1, ctx.sampleRate * .012, ctx.sampleRate), d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / d.length * 7)
    const out = ctx.createGain(); out.gain.value = .2; out.connect(ctx.destination); audio = { ctx, buf, out }
  }
  $('sound').textContent = audio ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', !!audio)
}
function crackle(n) {
  if (!audio || !n) return
  for (let k = 0, c = Math.min(7, Math.ceil(Math.log2(n + 1) / 1.7)); k < c; k++) {
    const s = audio.ctx.createBufferSource(), pan = audio.ctx.createStereoPanner()
    s.buffer = audio.buf; s.playbackRate.value = .5 + Math.random() * 1.6; pan.pan.value = Math.random() * 1.6 - .8
    s.connect(pan).connect(audio.out); s.start(audio.ctx.currentTime + Math.random() * .03)
  }
}

$('donate').onclick = async e => {
  const b = e.target.closest('button[data-copy]'); if (!b) return
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied' } catch { getSelection().selectAllChildren(b.parentNode.querySelector('code')); b.textContent = 'Selected' }
  setTimeout(() => { b.textContent = 'Copy' }, 1800)
}

// ---------------------------------------------------------------- frame
const shot = { p: [0, 0, 1], t: [0, 0, 0], s: [0, 0] }
let before = performance.now(), place = 0, lx = 0, ly = 0
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(.05, (now - before) / 1000); before = now
  if (scrollY < stops.at(-1) + H * 1.2) tick(dt)
}
function tick(dt) {
  clock += dt; advance()
  if (!show && !idling && !state.busy && state.mode !== 'held' && clock - state.quiet > 1.8) replay()

  if (state.mode === 'fall') {
    state.v += 30 * dt; state.y = Math.max(LOW, state.y - state.v * dt)
  } else if (state.mode !== 'held') {
    const k = 1 - Math.exp(-dt * 1.4); state.y += (home() - state.y) * k; state.x += (0 - state.x) * k
    if (state.mode === 'rise' && Math.abs(state.y - home()) < .05) state.mode = 'hang'
  }
  energy *= Math.exp(-dt * 1.1); glow.value += (energy - glow.value) * (1 - Math.exp(-dt * 7))
  slab.position.set(state.x, state.y, SLAB.z); slab.rotation.z = -state.x * .012

  // which section are we in
  let want = 0
  for (let i = 1; i < stops.length; i++) if (scrollY > stops[i - 1]) want = i - 1 + clamp((scrollY - stops[i - 1]) / (stops[i] - stops[i - 1]), 0, 1)
  place += (want - place) * (1 - Math.exp(-dt * 5))
  const i = Math.min(SHOTS.length - 2, Math.floor(place)); mixShot(SHOTS[i], SHOTS[i + 1], ease(clamp(place - i, 0, 1)), shot)
  const t = clock - born, pull = calm ? 1 : 1 - Math.pow(1 - clamp(t / 7.5, 0, 1), 3.2)
  if (pull < 1) mixShot(OPEN, { ...shot }, pull, shot)
  lx += ((state.lookX || 0) - lx) * (1 - Math.exp(-dt * 2)); ly += ((state.lookY || 0) - ly) * (1 - Math.exp(-dt * 2))
  aimAt.fromArray(shot.t); eye.fromArray(shot.p).sub(aimAt)
  eye.applyAxisAngle(va.set(0, 1, 0), lx * .09 + (calm ? 0 : Math.sin(clock * .11) * .09))
  eye.y += (-ly * .05 + (calm ? 0 : Math.sin(clock * .083) * .025)) * eye.length(); eye.add(aimAt)
  camera.position.copy(eye); camera.lookAt(aimAt)
  camera.setViewOffset(W, H, -shot.s[0] * W, shot.s[1] * H, W, H); camera.updateMatrixWorld()
  back.material.uniforms.uMid.value.set(.5 + shot.s[0], .5 + shot.s[1])

  stone.uniforms.uShow.value = 1 - clamp(place * 1.6, 0, 1) * .75
  fly.u.uTime.value = clock; fly.u.uEye.value.copy(eye); fly.u.uRest.value = 1 - glow.value * .45 + (calm ? 0 : 2.6 * Math.exp(-t * .9))
  post.end.u.time.value = clock; post.end.u.fade.value = calm ? 1 : clamp(t / .35, 0, 1); post.end.u.foot.value = 1 - clamp(place * 2, 0, 1)
  post.render(scene, camera)
}
buildSlab(Array.from({ length: 900 }, (_, i) => [140 + 90000 / (i + 1), 1 + i % 7]))
resize(); addEventListener('resize', resize); connect(); pantry()
live({ onBlock: landed, onNext: buildSlab, onPay: served, onOpen: pantry })
fetchStrands('strands.bin.gz').then(d => {
  fly = new Fly(d, { every: small ? 2 : 1, samples: small ? 16 : 22 }); scene.add(fly); resize(); born = clock; before = performance.now()
  state.y = 8.5; replay(); requestAnimationFrame(frame)
}).catch(e => { $('story').textContent = 'The brain could not be drawn: ' + e.message })
