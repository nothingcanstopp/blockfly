// HDR render target, a mip-chain bloom and the final grade.
import * as THREE from 'three'
const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
const pass = (uniforms, frag, blending = THREE.NoBlending) => {
  const m = new THREE.Mesh(tri, new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, blending, transparent: blending !== THREE.NoBlending,
    vertexShader: 'varying vec2 v; void main() { v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'varying vec2 v;' + frag
  }))
  m.frustumCulled = false
  const s = new THREE.Scene(); s.add(m)
  return { s, u: uniforms }
}
export class Post {
  constructor(renderer, levels = 6) {
    this.r = renderer
    const opt = { type: THREE.HalfFloatType, depthBuffer: false }
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
    this.mips = Array.from({ length: levels }, () => new THREE.WebGLRenderTarget(4, 4, opt))
    this.down = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 g(float x, float y) { vec3 c = min(texture2D(t, v + px * vec2(x, y)).rgb, vec3(30.)); return first > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .12) : c; }
      void main() { vec3 c = g(0., 0.) * .125 + (g(-2., 2.) + g(2., 2.) + g(-2., -2.) + g(2., -2.)) * .03125 + (g(0., 2.) + g(-2., 0.) + g(2., 0.) + g(0., -2.)) * .0625
        + (g(-1., 1.) + g(1., 1.) + g(-1., -1.) + g(1., -1.)) * .125; gl_FragColor = vec4(c, 1.); }`)
    this.up = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `uniform sampler2D t; uniform vec2 px; uniform float k;
      vec3 g(float x, float y) { return texture2D(t, v + px * vec2(x, y)).rgb; }
      void main() { gl_FragColor = vec4(k * (g(0., 0.) * 4. + (g(-1., 0.) + g(1., 0.) + g(0., -1.) + g(0., 1.)) * 2. + g(-1., -1.) + g(1., -1.) + g(-1., 1.) + g(1., 1.)) / 16., 1.); }`, THREE.AdditiveBlending)
    this.end = pass({ t: { value: this.main.texture }, b: { value: this.mips[0].texture }, time: { value: 0 }, fade: { value: 0 }, foot: { value: 1 }, aspect: { value: 1 } }, `uniform sampler2D t, b; uniform float time, fade, foot, aspect;
      vec3 aces(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      float n(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 q = (v - .5) * vec2(min(aspect, 1.6) / 1.6, 1.);
        vec3 c = texture2D(t, v).rgb * .9 + texture2D(b, v).rgb * .13;
        c *= 1. - smoothstep(.25, .85, length(q)) * .75;
        c *= mix(1., mix(.16, 1., smoothstep(.04, .46, v.y)), foot);
        c = pow(aces(c * fade), vec3(1. / 2.2));
        gl_FragColor = vec4(c + (n(gl_FragCoord.xy + fract(time) * 91.) - .5) * .028, 1.);
      }`)
  }
  size(w, h) {
    this.main.setSize(w, h); this.end.u.aspect.value = w / h
    for (const m of this.mips) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); m.setSize(w, h) }
  }
  run(s, target) { this.r.setRenderTarget(target); this.r.render(s, cam) }
  render(scene, camera) {
    const { r, main, mips, down, up } = this
    r.autoClear = true; r.setRenderTarget(main); r.render(scene, camera)
    let from = main
    mips.forEach((m, i) => { down.u.t.value = from.texture; down.u.px.value.set(1 / from.width, 1 / from.height); down.u.first.value = +(i === 0); this.run(down.s, m); from = m })
    r.autoClear = false
    for (let i = mips.length - 1; i > 0; i--) { up.u.t.value = mips[i].texture; up.u.px.value.set(1 / mips[i].width, 1 / mips[i].height); this.run(up.s, mips[i - 1]) }
    r.autoClear = true; this.run(this.end.s, null)
  }
}
