// Arena, top-down camera and the Archer moving with idle/run.
// Open /?assets for the asset and animation check scene.
import * as THREE from 'three';
import { loadAssets } from './assets/loader';
import { CHARACTERS } from './assets/manifest';
import { arena01 } from './data/maps/arena01';
import { startAssetCheck } from './debug/assetCheck';
import { ArenaView } from './entities/arena';
import { Unit } from './entities/unit';
import { TopDownCamera } from './systems/camera';
import { Input } from './systems/input';
import { parseMap } from './systems/map';

const app = document.getElementById('app')!;
const overlay = document.getElementById('overlay')!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec5e8);
scene.add(new THREE.HemisphereLight(0xfff1dd, 0x5d6b7a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-12, 26, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.04;
// Covers the whole arena, so the light does not have to follow the player.
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 24, bottom: -24, near: 1, far: 70 });
scene.add(sun);

function setStatus(html: string) {
  overlay.innerHTML = `<div style="position:absolute;left:16px;top:16px;padding:10px 14px;background:#0009;color:#fff;border-radius:8px;font-size:14px;line-height:1.5">${html}</div>`;
}

function startGame(lib: Awaited<ReturnType<typeof loadAssets>>) {
  const map = parseMap(arena01);
  const arena = new ArenaView(lib, map);
  scene.add(arena.group);
  const player = new Unit(lib, CHARACTERS.archer, { speed: 6, radius: 0.5 }, map.playerSpawn);
  scene.add(player.root);
  const input = new Input();
  const view = new TopDownCamera(player.position, map.halfWidth, map.halfDepth);
  setStatus('Move: <b>WASD</b> or arrow keys');
  return {
    camera: view.camera,
    update: (dt: number) => {
      player.update(input.move(), map.rocks, dt);
      arena.update(player.position, dt);
      view.follow(player.position, dt);
    },
  };
}

async function start() {
  const lib = await loadAssets((d, t) => setStatus(`Loading assets… ${d}/${t}`));
  const view = new URLSearchParams(location.search).has('assets')
    ? startAssetCheck(lib, scene, setStatus)
    : startGame(lib);

  const resize = () => {
    view.camera.aspect = window.innerWidth / window.innerHeight;
    view.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  resize();
  window.addEventListener('resize', resize);

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((t) => {
    timer.update(t);
    // Cap the step, so a background tab does not teleport units on return.
    view.update(Math.min(timer.getDelta(), 0.05));
    renderer.render(scene, view.camera);
  });
}

start().catch((err) => {
  console.error(err);
  setStatus(`<b style="color:#f88">Error:</b> ${String(err.message ?? err)}`);
});
