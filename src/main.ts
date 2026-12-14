// Sets up the renderer and runs the game loop.
//   /?mode=teams2v2   skip the menu: duel, teams2v2 or ffa
//   /?champion=tank   the same, as the Tank
//   /?touch           show the touch sticks on a computer, usable with the mouse
//   /?perf            start with the performance numbers open
//   /?assets          asset and animation check scene
import * as THREE from 'three';
import { loadAssets } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { MODE_ALIASES, MODES, type ModeKey } from './data/modes';
import { startAssetCheck } from './debug/assetCheck';
import { Game } from './game';
import { QUALITY } from './render/config';
import { SKY, SUN, SUN_DIRECTION } from './render/ground';
import { takePortraits } from './render/portraits';
import { QUALITY_CHOICES, QualitySetting, type QualityChoice } from './render/quality';
import { OUTLINE_LAYER } from './render/toon';
import { MobileShell } from './ui/mobileShell';
import { PerfOverlay } from './ui/perf';
import { storage } from './ui/storage';

const app = document.getElementById('app')!;
const overlay = document.getElementById('overlay')!;
const params = new URLSearchParams(location.search);
const device = matchMedia('(pointer: coarse)').matches ? 'phone' : 'desktop';
const picked = storage.get('quality') as QualityChoice | null;
const quality = new QualitySetting(device === 'phone', picked && QUALITY_CHOICES.includes(picked) ? picked : 'auto', () => applyQuality());

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);

let camera: THREE.PerspectiveCamera | undefined;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa98f6b);
scene.add(new THREE.HemisphereLight(SKY.color, SKY.ground, SKY.intensity));
const sun = new THREE.DirectionalLight(SUN.color, SUN.intensity);
sun.position.copy(SUN_DIRECTION);
sun.castShadow = true;
sun.shadow.normalBias = 0.04;
// Covers the whole arena, so the light does not have to follow the player. Turned like the
// arena, so no part of the shadow map is wasted. Only units are in it, see render/ground.ts.
sun.shadow.camera.up.set(0, 0, -1);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 70 });
scene.add(sun);

function applyQuality(): void {
  const { maxPixelRatio, shadowMapSize, outlines } = QUALITY[device][quality.level];
  if (outlines) camera?.layers.enable(OUTLINE_LAYER);
  else camera?.layers.disable(OUTLINE_LAYER);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (sun.shadow.mapSize.x === shadowMapSize) return;
  sun.shadow.mapSize.setScalar(shadowMapSize);
  sun.shadow.map?.dispose();
  sun.shadow.map = null; // three.js makes a new one of the right size
}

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
  camera = view.camera;
  const perf = new PerfOverlay(overlay, renderer, quality, params.has('perf'));

  const resize = () => {
    view.camera.aspect = window.innerWidth / window.innerHeight;
    view.camera.updateProjectionMatrix();
    applyQuality();
  };
  resize();
  window.addEventListener('resize', resize);

  // Compile every shader now, also of hidden objects, so first uses do not stutter.
  await renderer.compileAsync(scene, view.camera);

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((t) => {
    timer.update(t);
    if (shell?.blocking) return perf.pause();
    perf.begin();
    // Below 10 fps, and after coming back to the tab, the game slows down instead of jumping.
    view.update(Math.min(timer.getDelta(), 0.1));
    perf.beginRender();
    renderer.render(scene, view.camera);
    perf.end();
  });
}

start().catch((err) => {
  console.error(err);
  setStatus(`<b style="color:#f88">Error:</b> ${String(err.message ?? err)}`);
});
