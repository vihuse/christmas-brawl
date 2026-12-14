// Sets up the renderer and runs the game loop.
//   /?mode=teams2v2   skip the menu: duel, teams2v2 or ffa
//   /?champion=tank   the same, as the Tank
//   /?touch           show the touch sticks on a computer, usable with the mouse
//   /?perf            frame rate, draw calls and triangles
//   /?assets          asset and animation check scene
import * as THREE from 'three';
import { loadAssets } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { MODE_ALIASES, MODES, type ModeKey } from './data/modes';
import { startAssetCheck } from './debug/assetCheck';
import { Game } from './game';
import { QUALITY } from './render/config';
import { takePortraits } from './render/portraits';
import { MobileShell } from './ui/mobileShell';
import { PerfOverlay } from './ui/perf';

const app = document.getElementById('app')!;
const overlay = document.getElementById('overlay')!;
const params = new URLSearchParams(location.search);
const quality = matchMedia('(pointer: coarse)').matches ? QUALITY.phone : QUALITY.desktop;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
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
Object.assign(sun.shadow.camera, { left: -31, right: 31, top: 28, bottom: -28, near: 1, far: 70 });
scene.add(sun);

const status = document.createElement('div');
status.className = 'status';
overlay.append(status);
const setStatus = (html: string) => {
  status.innerHTML = html;
  status.hidden = html === '';
};

/** A URL option that names an entry of `options`. */
function choice<T extends string>(name: string, options: Record<T, unknown>): T | undefined {
  const value = params.get(name) ?? '';
  return Object.hasOwn(options, value) ? (value as T) : undefined;
}

async function start() {
  const lib = await loadAssets((d, t) => setStatus(`Loading assets: ${d}/${t}`));
  let view: { camera: THREE.PerspectiveCamera; update: (dt: number) => void };
  let shell: MobileShell | undefined;
  if (params.has('assets')) {
    view = startAssetCheck(lib, scene, setStatus);
  } else {
    const portraits = takePortraits(renderer, lib);
    const game = new Game(lib, scene, renderer.domElement, overlay, portraits, params.has('touch'), setStatus);
    const alias = choice('mode', MODE_ALIASES);
    const mode = alias ? MODE_ALIASES[alias] : choice<ModeKey>('mode', MODES);
    const champion = choice<ChampionKey>('champion', CHAMPIONS);
    if (mode || champion) game.start(mode ?? 'duel', champion ?? 'archer');
    else game.menu();
    shell = new MobileShell(overlay, () => game.menu(), () => game.rematch());
    view = game;
  }
  const perf = params.has('perf') ? new PerfOverlay(overlay, renderer) : undefined;

  const resize = () => {
    view.camera.aspect = window.innerWidth / window.innerHeight;
    view.camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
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
    // Below 10 fps, and after coming back to the tab, the game slows down instead of jumping.
    view.update(Math.min(timer.getDelta(), 0.1));
    renderer.render(scene, view.camera);
    perf?.update();
  });
}

start().catch((err) => {
  console.error(err);
  setStatus(`<b style="color:#f88">Error:</b> ${String(err.message ?? err)}`);
});
