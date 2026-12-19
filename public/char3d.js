// 3D character viewer for Our Room. Loaded only on the Profile tab and the Customize sheet.
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/meshopt_decoder.module.js';
import { clone as skClone } from './vendor/three/SkeletonUtils.js';

const C = window.OurRoom3D;
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const glbs = new Map(); const texs = new Map();
const glb = (m) => { if (!glbs.has(m)) glbs.set(m, loader.loadAsync('/3d/' + m + '.glb')); return glbs.get(m); };
const TL = new THREE.TextureLoader();
function tex(name) { if (!texs.has(name)) { const t = TL.load('/3d/tex/' + name + '.webp'); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.magFilter = THREE.NearestFilter; texs.set(name, t); } return texs.get(name); }

function material(name, look, it) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  if (name === 'M_skin' || name === 'M_lips') m.map = tex('skin_skin_' + look.skin);
  else if (name === 'M_eye') m.map = tex('eyes_eye_' + look.eyes);
  else if (name === 'M_eyebrows') { m.color.set('#' + (look.browColor || look.hairColor)); m.roughness = 0.7; } // eyebrows: own colour, falls back to hair colour for older looks
  else if (name === 'M_hair') { m.color.set('#' + look.hairColor); m.roughness = 0.7; }
  else if (name === 'M_glass') { m.color.set(it && it.fx === 'shade' ? '#1b1b22' : '#cfe3ff'); m.transparent = true; m.opacity = it && it.fx === 'shade' ? 0.85 : 0.25; m.roughness = 0.1; }
  else if (name === 'M_clockandjewel') { m.map = tex('clock_clock_and_jwel'); m.metalness = 0.6; m.roughness = 0.35; }
  else if (name === 'M_cloth' || name === 'M_beltstrap') {
    if (!it) { m.color.set('#34364a'); m.roughness = 0.9; } // beanies / scrunchies on hair styles
    else if (it.tx) m.map = tex('tx_' + it.tx); else m.map = tex('cloth_' + (it.pal || 'classic_cozy'));
  }
  if (it && it.fx === 'gold' && name !== 'M_glass') { m.map = null; m.color.set('#e8b64a'); m.metalness = 1; m.roughness = 0.28; }
  if (it && it.fx === 'neon' && name !== 'M_glass') { m.map = null; m.color.set('#1a0b2e'); m.emissive = new THREE.Color('#ff3df0'); m.emissiveIntensity = 0.9; m.roughness = 0.4; }
  return m;
}
const ENV = { gold: null };
function envFor(renderer) {
  if (ENV.gold) return ENV.gold;
  const pm = new THREE.PMREMGenerator(renderer); const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(5, 16, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide })));
  const l = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 4), new THREE.MeshBasicMaterial({ color: 0xffe6b0 })); l.position.set(2, 3, 2); s.add(l);
  ENV.gold = pm.fromScene(s, 0.04).texture; pm.dispose(); return ENV.gold;
}
// gentle idle: arms relaxed down from the A-pose, breathing, a little sway and head motion
function idleClip(bones) {
  const T = [0, 1, 2, 3, 4]; const tracks = [];
  const q = (b, fn) => { const o = bones[b]; if (!o) return; const base = o.quaternion.clone(); const vals = [];
    for (const t of T) { const e = fn(t); const d = new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2])); vals.push(...base.clone().multiply(d).toArray()); }
    tracks.push(new THREE.QuaternionKeyframeTrack(o.name + '.quaternion', T, vals)); };
  const s = (t, a) => Math.sin(t / 4 * Math.PI * 2) * a;
  // upper arms swing down around the body's forward axis, worked out in model space so both sides mirror properly
  const rel = (o) => { const out = new THREE.Quaternion(); const chain = []; for (let p = o.parent; p && p.type !== 'Scene' && !p.userData.c3root; p = p.parent) chain.unshift(p); for (const p of chain) out.multiply(p.quaternion); return out; };
  const qa = (b, lb) => { const o = bones[b], c = bones[lb]; if (!o || !c) return; const root = (() => { let p = o; while (p.parent && !p.userData.c3root) p = p.parent; return p; })();
    root.updateWorldMatrix(true, true); const inv = root.matrixWorld.clone().invert();
    const p0 = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv), p1 = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld).applyMatrix4(inv);
    const dir = p1.sub(p0).normalize(); const side = Math.sign(dir.x) || 1;
    const base = o.quaternion.clone(); const pw = rel(o); const pwi = pw.clone().invert(); const vals = [];
    for (const t of T) { const tgt = new THREE.Vector3(side * (0.2 + s(t, 0.02)), -1, 0.04 + s(t, 0.03)).normalize(); const rw = new THREE.Quaternion().setFromUnitVectors(dir, tgt);
      vals.push(...pwi.clone().multiply(rw).multiply(pw).multiply(base).toArray()); }
    tracks.push(new THREE.QuaternionKeyframeTrack(o.name + '.quaternion', T, vals)); return { o, side, root, inv }; };
  const arms = [qa('LeftUpperArm', 'LeftLowerArm'), qa('RightUpperArm', 'RightLowerArm')].filter(Boolean);
  // soft elbow bend: swing each forearm a little forward (and slightly inward) from the relaxed upper arm
  for (const [lb, hb, A] of [['LeftLowerArm', 'LeftHand', arms[0]], ['RightLowerArm', 'RightHand', arms[1]]]) {
    const o = bones[lb], c = bones[hb]; if (!o || !c || !A) continue;
    const { root, inv } = A; const pos = (b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv);
    const pwOf = (bone, extraQ) => { const out = new THREE.Quaternion(); const chain = []; for (let p = bone.parent; p && p.type !== 'Scene' && !p.userData.c3root; p = p.parent) chain.unshift(p); for (const p of chain) out.multiply(p === A.o ? extraQ : p.quaternion); return out; };
    const base = o.quaternion.clone(); const vals = [];
    for (let i = 0; i < T.length; i++) {
      const uq = new THREE.Quaternion().fromArray(tracks.find((tr) => tr.name === A.o.name + '.quaternion').values, i * 4);
      A.o.quaternion.copy(uq); root.updateWorldMatrix(true, true);
      const dir = pos(c).sub(pos(o)).normalize(); const side = Math.sign(pos(o).x) || 1;
      const tgt = new THREE.Vector3(dir.x - side * 0.06, dir.y, dir.z + 0.32 + s(T[i], 0.035)).normalize();
      const pw = pwOf(o, uq); const rw = new THREE.Quaternion().setFromUnitVectors(dir, tgt);
      vals.push(...pw.clone().invert().multiply(rw).multiply(pw).multiply(base).toArray());
    }
    A.o.quaternion.copy(A.o.quaternion); root.updateWorldMatrix(true, true);
    tracks.push(new THREE.QuaternionKeyframeTrack(o.name + '.quaternion', T, vals));
  }
    q('Spine', (t) => [s(t * 2, 0.012), 0, s(t, 0.02)]);
  q('Chest', (t) => [s(t * 2, 0.02), 0, 0]);
  q('Neck', (t) => [s(t * 2 + 0.5, 0.015), s(t, 0.05), 0]);
  q('Head', (t) => [0, s(t + 0.7, 0.06), s(t, -0.02)]);
  q('Hips', (t) => [0, s(t, 0.03), s(t, -0.015)]);
  return new THREE.AnimationClip('idle', 4, tracks);
}
function partsOf(look) {
  const L = look || C.DEFAULT.M; const g = L.g === 'F' ? 'F' : 'M'; const out = [];
  const it = (id) => (id ? C.BY_ID[id] : null);
  const hat = it(L.hat);
  out.push({ mesh: hat ? hat.mesh : L.hair, it: hat || null });
  for (const s of ['top', 'bot', 'shoes', 'glasses', 'ear', 'watch', 'beard']) { const x = it(L[s]); if (x && x.mesh && C.fits(x, g)) out.push({ mesh: x.mesh, it: x }); }
  return out;
}
async function build(look, renderer) {
  const L = look; const g = L.g === 'F' ? 'F' : 'M';
  const parts = partsOf(L);
  const [base, ...pg] = await Promise.all([glb(g + '_body'), ...parts.map((p) => glb(p.mesh))]);
  const root = skClone(base.scene); root.userData.c3root = true; const bones = {}; root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const hide = new Set(); let feet = g === 'F' ? 'feet_LH' : 'feet_LH'; let shoes = false;
  parts.forEach((p) => { if (p.it && p.it.hide) p.it.hide.split(' ').forEach((x) => hide.add(x.toLowerCase())); if (p.it && p.it.slot === 'shoes') { shoes = true; feet = p.it.feet; } });
  if (parts.some((p) => p.it && p.it.slot === 'top')) hide.add('bra');
  const face = L.face === '2' ? 'head2' : 'head1';
  root.traverse((o) => { if (!o.isMesh) return; o.frustumCulled = false;
    const n = o.name.toLowerCase().replace(/^[mf]_body_/, '');
    const key = n.replace(/_\d+$/, '');
    if (key === 'head1' || key === 'head2') o.visible = key === face;
    else if (key === 'feet_lh' || key === 'feet_hh') o.visible = key === (shoes && feet ? feet.toLowerCase() : 'feet_lh'); // closed shoes sit over the bare feet, so the ankles stay
    else if (hide.has(key)) o.visible = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const nm = mats.map((m) => material(m.name, L, null)); o.material = Array.isArray(o.material) ? nm : nm[0]; });
  const env = envFor(renderer);
  pg.forEach((gl, i) => { const p = parts[i]; const sc = skClone(gl.scene); const list = []; sc.traverse((o) => { if (o.isMesh) list.push(o); });
    sc.updateMatrixWorld(true);
    for (const o of list) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const nm = mats.map((m) => { const x = material(m.name, L, p.it); if (x.metalness > 0.5) x.envMap = env; return x; }); o.material = Array.isArray(o.material) ? nm : nm[0]; o.frustumCulled = false;
      if (o.isSkinnedMesh) { const sk = o.skeleton; o.bind(new THREE.Skeleton(sk.bones.map((b) => bones[b.name] || b), sk.boneInverses), o.bindMatrix); o.removeFromParent(); root.add(o); }
      else { const m = o.matrixWorld.clone(); o.removeFromParent(); root.updateMatrixWorld(true); const hb = (/watch/i.test(p.mesh) && bones.LeftHand) ? bones.LeftHand : bones.Head; hb.add(o); // watches ride the wrist, everything else the head
      m.premultiply(hb.matrixWorld.clone().invert()); m.decompose(o.position, o.quaternion, o.scale); }
    } });
  return { root, bones };
}
export function supported() { try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; } }
export function mount(el, look, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  el.appendChild(renderer.domElement); renderer.domElement.className = 'c3d-canvas';
  const scene = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(26, 1, 0.05, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9a8c4, 1.9)); const d = new THREE.DirectionalLight(0xfff6ee, 2.1); d.position.set(1.4, 3, 2.6); scene.add(d);
  const rim = new THREE.DirectionalLight(0xdfe8ff, 1.1); rim.position.set(-2, 2.2, -2.4); scene.add(rim); const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(-1.6, 0.8, 2.2); scene.add(fill);
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.06, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 })); stage.position.y = -0.03; scene.add(stage);
  const turn = new THREE.Group(); scene.add(turn);
  let curW = 0, curH = 0, mixer = null, cur = null, key = '', alive = true, raf = 0, last = 0, rotY = opts.rot || 0.35, drag = null, visible = true, token = 0;
  const size = () => { const w = el.clientWidth || 200, h = el.clientHeight || 300; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); curW = w; curH = h; renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px'; cam.aspect = w / h; const fit = opts.fit || 1;
    frame(fit); };
  // crate reveal: frame the new item so it is big and centred (pants on the legs, shoes at the feet, glasses/caps/earrings on the head...)
  const FOCUS = { top: [1.12, 1.5], bot: [0.52, 2.35], shoes: [0.3, 1.7], hat: [1.5, 1.05], glasses: [1.52, 0.95], beard: [1.46, 1.0], ear: [1.5, 1.0], watch: [0.82, 1.8] };
  const frame = (fit) => { const f = FOCUS[opts.focus]; const tall = Math.max(1, 0.62 / cam.aspect);
    if (f && cam.aspect > 0.8) { const d = f[1] * Math.max(1, 1 / cam.aspect); const x = opts.focus === 'watch' ? 0.2 : 0; cam.position.set(x, f[0], d); cam.lookAt(x, f[0], 0); }
    else { cam.position.set(0, 0.86, 4.1 / fit * tall); cam.lookAt(0, 0.82, 0); }
    cam.updateProjectionMatrix(); };
  function bg(L) { const b = L && L.bg && C.BY_ID[L.bg]; el.style.background = b ? (b.b.length > 1 ? 'linear-gradient(160deg,#' + b.b[0] + ',#' + b.b[1] + ')' : '#' + b.b[0]) : ''; }
  async function set(L) {
    const k = JSON.stringify(L || null); if (k === key) return; key = k; const my = ++token; bg(L);
    try { const { root, bones } = await build(L || C.DEFAULT.M, renderer); if (!alive || my !== token) return;
      if (cur) turn.remove(cur); cur = root; turn.add(root); mixer = new THREE.AnimationMixer(root); mixer.clipAction(idleClip(bones)).play(); mixer.update(opts.t0 || 0.6); el.classList.add('ready'); draw(); }
    catch (e) { console.warn('3D load failed', e); if (opts.onFail) opts.onFail(e); }
  }
  function draw() { turn.rotation.y = rotY; renderer.render(scene, cam); }
  function loop(t) { if (!alive) return; raf = requestAnimationFrame(loop); if (!visible || document.hidden) return; if (t - last < 33) return; if ((el.clientWidth && el.clientWidth !== curW) || (el.clientHeight && el.clientHeight !== curH)) size(); const dt = Math.min(0.1, (t - last) / 1000); last = t; if (mixer) mixer.update(dt); draw(); }
  const down = (e) => { drag = { x: e.clientX, r: rotY }; el.setPointerCapture && el.setPointerCapture(e.pointerId); };
  const move = (e) => { if (drag) { rotY = drag.r + (e.clientX - drag.x) * 0.012; } };
  const up = () => { drag = null; };
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es.some((x) => x.isIntersecting); }) : null; if (io) io.observe(el);
  const ro = 'ResizeObserver' in window ? new ResizeObserver(size) : null; if (ro) ro.observe(el);
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (opts.onFail) opts.onFail(new Error('context lost')); });
  size(); set(look); raf = requestAnimationFrame(loop);
  return { set, dispose() { alive = false; cancelAnimationFrame(raf); if (io) io.disconnect(); if (ro) ro.disconnect(); renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); renderer.domElement.remove(); } };
}
