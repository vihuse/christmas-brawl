// Sets up the renderer and runs the game loop.
//   /?champion=tank   play as the Tank
//   /?assets          asset and animation check scene
import * as THREE from 'three';
import { loadAssets } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { startAssetCheck } from './debug/assetCheck';
import { Game } from './game';
import { Input } from './systems/input';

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

const status = document.createElement('div');
status.style.cssText =
  'position:absolute;left:16px;top:16px;padding:10px 14px;background:#0009;color:#fff;border-radius:8px;font-size:14px;line-height:1.5';
overlay.append(status);
const setStatus = (html: string) => {
  status.innerHTML = html;
};

async function start() {
  const lib = await loadAssets((d, t) => setStatus(`Loading assets: ${d}/${t}`));
  const params = new URLSearchParams(location.search);
  const wanted = params.get('champion') ?? '';
  const champion = Object.hasOwn(CHAMPIONS, wanted) ? (wanted as ChampionKey) : 'archer';
  const view = params.has('assets')
    ? startAssetCheck(lib, scene, setStatus)
    : new Game(lib, scene, new Input(renderer.domElement), champion, setStatus, overlay);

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
