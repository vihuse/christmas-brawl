// Sets up the renderer and runs the game loop.
//   /?champion=tank   play as the Tank
//   /?touch           show the touch sticks on a computer, usable with the mouse
//   /?perf            frame rate, draw calls and triangles
//   /?assets          asset and animation check scene
import * as THREE from 'three';
import { loadAssets } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { startAssetCheck } from './debug/assetCheck';
import { Game } from './game';
import { QUALITY } from './render/config';
import { MobileShell } from './ui/mobileShell';
import { PerfOverlay } from './ui/perf';

const app = document.getElementById('app')!;
const overlay = document.getElementById('overlay')!;
const params = new URLSearchParams(location.search);
const quality = matchMedia('(pointer: coarse)').matches ? QUALITY.phone : QUALITY.desktop;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa98f6b);
scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8f7f70, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(-12, 26, 10);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(quality.shadowMapSize);
sun.shadow.normalBias = 0.04;
// Covers the whole arena, so the light does not have to follow the player.
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 24, bottom: -24, near: 1, far: 70 });
scene.add(sun);

const status = document.createElement('div');
status.className = 'status';
overlay.append(status);
const setStatus = (html: string) => {
  status.innerHTML = html;
  status.hidden = html === '';
};

async function start() {
  const lib = await loadAssets((d, t) => setStatus(`Loading assets: ${d}/${t}`));
  const wanted = params.get('champion') ?? '';
  const champion = Object.hasOwn(CHAMPIONS, wanted) ? (wanted as ChampionKey) : 'archer';
  let view: { camera: THREE.PerspectiveCamera; update: (dt: number) => void };
  let shell: MobileShell | undefined;
  if (params.has('assets')) {
    view = startAssetCheck(lib, scene, setStatus);
  } else {
    const game = new Game(lib, scene, renderer.domElement, overlay, champion, params.has('touch'), setStatus);
    shell = new MobileShell(overlay, () => game.restart());
    view = game;
  }
  const perf = params.has('perf') ? new PerfOverlay(overlay, renderer) : undefined;

  const resize = () => {
    view.camera.aspect = window.innerWidth / window.innerHeight;
    view.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  resize();
  window.addEventListener('resize', resize);

  // Compile every shader now, also of hidden objects, so first uses do not stutter.
  await renderer.compileAsync(scene, view.camera);

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((t) => {
    timer.update(t);
    if (shell?.blocking) return;
    // Cap the step, so a background tab does not teleport units on return.
    view.update(Math.min(timer.getDelta(), 0.05));
    renderer.render(scene, view.camera);
    perf?.update();
  });
}

start().catch((err) => {
  console.error(err);
  setStatus(`<b style="color:#f88">Error:</b> ${String(err.message ?? err)}`);
});
