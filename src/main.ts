// M1: asset check scene. Shows every manifest character with its weapons and
// lets you preview each logical animation. Replaced by the game loop in M2.
import * as THREE from 'three';
import { loadAssets, instantiateCharacter, getClip, type CharacterInstance } from './assets/loader';
import { CHARACTERS, ENEMIES, animName, type AnimKey, type CharacterAsset } from './assets/manifest';

const app = document.getElementById('app')!;
const overlay = document.getElementById('overlay')!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec5e8);
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 4.5, 9);
camera.lookAt(0, 1, 0);

scene.add(new THREE.HemisphereLight(0xfff1dd, 0x5d6b7a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(4, 8, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(8, 48),
  new THREE.MeshStandardMaterial({ color: 0x7fb069 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const ANIM_KEYS: AnimKey[] = ['idle', 'run', 'walk', 'attack', 'skill', 'hit', 'death', 'spawn'];

function setStatus(html: string) {
  overlay.innerHTML = `<div style="position:absolute;left:16px;top:16px;padding:10px 14px;background:#0009;color:#fff;border-radius:8px;font-size:14px;line-height:1.5">${html}</div>`;
}

async function start() {
  setStatus('Loading assets…');
  const lib = await loadAssets((d, t) => setStatus(`Loading assets… ${d}/${t}`));

  const entries: [string, CharacterAsset][] = [
    ...Object.entries(CHARACTERS),
    ...Object.entries(ENEMIES),
  ];
  const units: { name: string; asset: CharacterAsset; inst: CharacterInstance }[] = [];
  entries.forEach(([name, asset], i) => {
    const inst = instantiateCharacter(lib, asset);
    inst.root.position.x = (i - (entries.length - 1) / 2) * 2;
    if (name === 'tank') inst.root.scale.setScalar(1.25);
    scene.add(inst.root);
    units.push({ name, asset, inst });
  });

  let current = 0;
  const play = (idx: number) => {
    current = (idx + ANIM_KEYS.length) % ANIM_KEYS.length;
    const key = ANIM_KEYS[current];
    for (const u of units) {
      u.inst.mixer.stopAllAction();
      const action = u.inst.mixer.clipAction(getClip(lib, animName(u.asset, key)));
      const once = key === 'death' || key === 'spawn';
      action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = once;
      action.reset().play();
    }
    setStatus(
      `<b>M1 asset check</b><br>${units.map((u) => u.name).join(' · ')}<br>` +
        `Animation: <b>${key}</b> → <code>${animName(units[0].asset, key)}</code><br>` +
        `<span style="opacity:.7">← / → or 1–${ANIM_KEYS.length} to switch</span>`,
    );
  };
  play(0);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') play(current + 1);
    else if (e.key === 'ArrowLeft') play(current - 1);
    else if (/^[1-8]$/.test(e.key)) play(Number(e.key) - 1);
  });

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((t) => {
    timer.update(t);
    const dt = timer.getDelta();
    for (const u of units) u.inst.mixer.update(dt);
    renderer.render(scene, camera);
  });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

start().catch((err) => {
  console.error(err);
  setStatus(`<b style="color:#f88">Error:</b> ${String(err.message ?? err)}`);
});
