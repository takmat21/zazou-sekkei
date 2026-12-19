// 軽い3D（ページの中の枠に出す）。視点は view.json、形は scene_lo.glb。ZCAD（zouen・kenchiku）の 3D と同じ見せ方
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const box = document.getElementById('v3d');
const V = '?v=1219';
const fail = (t) => { const h = document.getElementById('hint'); if (h) h.textContent = t; const g = document.getElementById('gate'); if (g) { const b = g.querySelector('button'); if (b) { b.disabled = false; b.textContent = t; } } };

let META;
try { META = await (await fetch('view.json' + V)).json(); } catch (e) { fail('3Dを読みこめませんでした。ページを開き直してください'); throw e; }

// 枠・ボタン
box.innerHTML = '<div id="stage"><p id="load">3Dを読みこみ中…</p></div>'
  + '<div class="bar" id="bar"></div>'
  + '<p class="hint" id="hint">' + (matchMedia('(pointer: coarse)').matches
    ? '指を横に動かすと回る／2本指で寄る・ずらす／下の矢印で歩く（たてに動かすとページが進みます）'
    : 'ドラッグで回す／ホイールで寄る／右ドラッグでずらす／矢印キー・WASD・下の矢印で歩く') + '</p>';
const stage = document.getElementById('stage');
const bar = document.getElementById('bar');

let R;
try { R = new THREE.WebGLRenderer({antialias: true, powerPreference: 'high-performance'}); }
catch (e) { document.getElementById('load').textContent = 'この端末では3Dを表示できませんでした。下のパースと図面をご覧ください。'; throw e; }
const small = Math.min(screen.width, screen.height) < 700;
R.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.outputColorSpace = THREE.SRGBColorSpace;
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(R.domElement);

const S = new THREE.Scene();
const SKY_DAY = new THREE.Color('#cfdde6'), SKY_DUSK = new THREE.Color('#38405a');
S.background = SKY_DAY.clone(); S.fog = new THREE.Fog(0xdfe6e8, 30, 95);
const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
const ctl = new OrbitControls(cam, R.domElement);
ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.maxPolarAngle = Math.PI * 0.495; ctl.minDistance = 2; ctl.maxDistance = 80; ctl.screenSpacePanning = false;
R.domElement.style.touchAction = 'pan-y';      // スマホ：縦に動かすとページが進む
const hemi = new THREE.HemisphereLight(0xeef4ff, 0x7c7462, 1.05); S.add(hemi);
if (META.interior) hemi.groundColor.set(0xd9d3c8);      // 室内まで入る 3D：天井が下からの光で茶色に沈まない
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.castShadow = true;
sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
const L = META.lot; const cx = L[0] / 2000, cz = -L[1] / 2000;
sun.position.set(cx - 9, 14, cz + 11); sun.target.position.set(cx, 0, cz); S.add(sun, sun.target);
Object.assign(sun.shadow.camera, {left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60}); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
const P = (p) => new THREE.Vector3(p[0] / 1000, p[2] / 1000, -p[1] / 1000);

let glows = [], lamps = [], dusk = false, need = true, ready = false;

// 視点のボタン
const VIEWS = META.views || [];
const btns = VIEWS.map((v, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'b'; b.textContent = v.short; b.setAttribute('aria-pressed', 'false'); b.onclick = () => go(i, true); bar.appendChild(b); return b; });
const bd = document.createElement('button'); bd.type = 'button'; bd.className = 'b ex'; bd.textContent = '夕景'; bd.setAttribute('aria-pressed', 'false'); bd.onclick = () => setDusk(!dusk); if ((META.lights || []).length) bar.appendChild(bd);      // 灯りの無い 3D には夕景を出さない
// 歩く（前・後・左・右）：押している間、目と見る先を一緒に動かす
const mv = {f: 0, r: 0};
const pad = document.createElement('span'); pad.className = 'walk'; pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', '歩く');
[['←', 0, -1, '左へ'], ['↑', 1, 0, '前へ'], ['↓', -1, 0, '後ろへ'], ['→', 0, 1, '右へ']].forEach(([t, f, r, lab]) => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'b mv'; b.textContent = t; b.setAttribute('aria-label', lab);
  const on = (e) => { e.preventDefault(); mv.f = f; mv.r = r; anim = null; };
  const off = () => { mv.f = 0; mv.r = 0; };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  pad.appendChild(b);
});
bar.appendChild(pad);
const keys = {};
addEventListener('keydown', (e) => { if (!ready || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return; const k = e.key.toLowerCase(); if (['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d'].includes(k) && box.matches(':hover')) { keys[k] = true; anim = null; e.preventDefault(); } });
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
const _fw = new THREE.Vector3(), _rt = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
let tPrev = 0;
function walk(dt) {
  let f = mv.f + ((keys.arrowup || keys.w) ? 1 : 0) - ((keys.arrowdown || keys.s) ? 1 : 0);
  let r = mv.r + ((keys.arrowright || keys.d) ? 1 : 0) - ((keys.arrowleft || keys.a) ? 1 : 0);
  if (!f && !r) return false;
  cam.getWorldDirection(_fw); _fw.y = 0; if (_fw.lengthSq() < 1e-6) return false; _fw.normalize();
  _rt.crossVectors(_fw, _up).normalize();
  const sp = 2.2 * Math.min(dt, 0.05);              // 1秒に約2.2m
  const d = _fw.multiplyScalar(f * sp).add(_rt.multiplyScalar(r * sp));
  cam.position.add(d); ctl.target.add(d); return true;
}
let cur = 0, anim = null;

function size() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); need = true;
}
new ResizeObserver(size).observe(stage); size();

const named = [];      // 視点ごとに隠す物（2階を上から見る時の 屋根・天井）
function go(i, smooth) {
  const v = VIEWS[i]; if (!v) return; cur = i;
  for (const q of named) { const h = (v.hide || []).some(p => q.n.replace(':', '').startsWith(p.replace(':', ''))); if (h) q.o.visible = false; else if (q.hid) q.o.visible = true; q.hid = h; }
  btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  const tall = stage.clientWidth < stage.clientHeight * 1.2 && v.eye_m;   // 細い枠は横にずらした目（窓の縦框をまん中に置かない）
  const to = {p: P(tall ? v.eye_m : v.eye), t: P(tall ? v.look_m : v.look), fov: v.fov};
  if (!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) { cam.position.copy(to.p); ctl.target.copy(to.t); cam.fov = to.fov; cam.updateProjectionMatrix(); ctl.update(); anim = null; need = true; return; }
  anim = {t0: performance.now(), p0: cam.position.clone(), t0v: ctl.target.clone(), f0: cam.fov, to};
}
function setDusk(on) {
  dusk = on; bd.setAttribute('aria-pressed', String(on));
  S.background.copy(on ? SKY_DUSK : SKY_DAY); S.fog.color.set(on ? 0x3a4258 : 0xdfe6e8);
  hemi.intensity = on ? 0.28 : 1.05; sun.intensity = on ? 0.25 : 2.4; sun.color.set(on ? 0xff9a5a : 0xfff1dc);
  for (const g of glows) { if (g.win) g.m.emissive = new THREE.Color(on ? 0x8a5a2e : 0x000000); else { g.m.emissive = new THREE.Color(0xffc080); g.m.emissiveIntensity = on ? 2.2 : 0; } }
  for (const l of lamps) l.intensity = on ? 6 : 0;
  need = true;
}

new GLTFLoader().load('scene_lo.glb' + V, (g) => {
  const root = g.scene;
  const edgeMat = new THREE.LineBasicMaterial({color: 0x2b2926, transparent: true, opacity: .62});
  const edgeFaint = new THREE.LineBasicMaterial({color: 0x2b2926, transparent: true, opacity: .16});
  root.traverse(o => {
    if (o.name) named.push({o, n: o.name});
    if (!o.isMesh) return;
    // 読みこむと名前の「:」が消える（house:body → housebody）。頭の種類の名前のあとに「:」を戻す
    const n = (o.name || '').replace(/^(house|zone|grass|leaf|tree|fence|wall|light|ctx|stone|car|deck|misc|item)(?!:)/, '$1:');
    if (n.startsWith('grass:')) { o.visible = false; return; }
    o.receiveShadow = true;
    o.castShadow = !n.startsWith('zone:') && !n.startsWith('ctx:road') && !n.startsWith('ctx:ground');
    const m = o.material;
    if (n.startsWith('house:glass')) {        // ガラス：うすく透ける
      o.material = new THREE.MeshLambertMaterial({color: 0xc4d0d4, transparent: true, opacity: 0.28, depthWrite: false});
      glows.push({m: o.material, win: true}); o.castShadow = false;
    } else if (n.startsWith('house:') || n.startsWith('ctx:house')) {   // 家は生成りの面＋細い輪郭
      const mat = new THREE.MeshLambertMaterial({color: m.color.clone().multiplyScalar(n.startsWith('ctx') ? .95 : 1.0), flatShading: true});
      if (n.startsWith('ctx')) { mat.transparent = true; mat.opacity = 0.45; }
      o.material = mat;
      o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 30), n.startsWith('ctx') ? edgeFaint : edgeMat));
    } else if (n.startsWith('leaf:')) {
      m.alphaTest = 0.45; m.transparent = false;
      o.customDepthMaterial = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking, map: m.map, alphaTest: 0.45});
    } else if (n.startsWith('light:glow') || n.startsWith('light:line')) {
      glows.push({m}); m.emissiveIntensity = 0;
    }
  });
  S.add(root);
  for (const l of (META.lights || []).slice(0, 10)) {     // 夕景の灯り（数を抑えて軽く）
    const pl = new THREE.PointLight(0xffb46a, 0, l.kind === 'up' ? 4.5 : 3, 2);
    pl.position.copy(P([l.at[0], l.at[1], (l.z || 0) + (l.kind === 'pole' ? 380 : 250)])); S.add(pl); lamps.push(pl);
  }
  const ld = document.getElementById('load'); if (ld) ld.remove();
  ready = true; box.dataset.ready = '1';
  go(0, false);
}, undefined, (e) => { const ld = document.getElementById('load'); if (ld) ld.textContent = '3Dのデータを読みこめませんでした。ページを開き直してください。'; console.warn(e); });

go(0, false);
ctl.addEventListener('change', () => need = true);

function loop(now) {
  requestAnimationFrame(loop);
  if (anim) {
    let k = Math.min(1, (now - anim.t0) / 900); k = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    cam.position.lerpVectors(anim.p0, anim.to.p, k); ctl.target.lerpVectors(anim.t0v, anim.to.t, k); cam.fov = anim.f0 + (anim.to.fov - anim.f0) * k; cam.updateProjectionMatrix();
    if (k >= 1) anim = null; need = true;
  }
  const dt = tPrev ? (now - tPrev) / 1000 : 0; tPrev = now;
  if (walk(dt)) need = true;
  if (ctl.update()) need = true;
  if (need && ready) { R.render(S, cam); need = false; }   // 動いている間だけ描く（スマホで軽い）
}
requestAnimationFrame(loop);
