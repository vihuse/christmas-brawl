// Sets up the renderer and runs the game loop.
//   /?mode=teams2v2   skip the menu, with bots: duel, teams2v2, teams3v3, duos, ffa, ffa6 or ffa8
//   /?champion=tank   the same, as the Tank
//   /?touch           show the touch sticks on a computer, usable with the mouse
//   /?room=ABCD       join that room with friends (the link that the lobby shares)
//   /?server=ws://localhost:8787   rooms on `npm run dev:server` instead of Cloudflare
//   /?net=local       play online against a server inside the page, see src/net
//   /?lag=100         the same with 100 ms more for a round trip. Also &jitter=40 (ms, at random)
//                     and &stall=2 (a pause of 0.3 s about every 2 s)
//   /?assets          asset and animation check scene
import * as THREE from 'three';
import { loadAssets } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { arena01 } from './data/maps/arena01';
import { PRESETS } from './data/modes';
import { startAssetCheck } from './debug/assetCheck';
import { Game } from './game';
import { ChampionStage } from './render/championStage';
import { QUALITY } from './render/config';
import { LocalServer } from './net/localServer';
import { SKY, SUN, SUN_DIRECTION } from './render/ground';
import { QUALITY_CHOICES, QualitySetting, type QualityChoice } from './render/quality';
import { OUTLINE_LAYER } from './render/toon';
import { parseMap } from './sim/map';
import { MobileShell } from './ui/mobileShell';
import { PerfOverlay } from './ui/perf';
import { Settings } from './ui/settings';
import './ui/topMiddle.css';
import { keepUpdated } from './ui/updater';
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

const topMiddle = document.createElement('div');
topMiddle.className = 'top-middle';
overlay.append(topMiddle);
const status = document.createElement('div');
status.className = 'status';
topMiddle.append(status);
const setStatus = (html: string) => {
  status.innerHTML = html;
  status.hidden = html === '';
};

/** A URL option that names an entry of `options`. */
function choice<T extends string>(name: string, options: Record<T, unknown>): T | undefined {
  const value = params.get(name) ?? '';
  return Object.hasOwn(options, value) ? (value as T) : undefined;
}

/** The online server for rooms. `?server=ws://localhost:8787` uses `npm run dev:server` instead. */
const SERVER = params.get('server') ?? 'wss://christmas-brawl.christmas-brawl.workers.dev';

/** A number of the URL that is at least 0. */
const amount = (name: string) => Math.max(0, Number(params.get(name)) || 0);

/** The server inside the page, if the URL asks for it. It runs on a timer, as a real one would. */
function localServer(): LocalServer | undefined {
  const options = { lag: amount('lag'), jitter: amount('jitter'), stall: amount('stall') };
  if (params.get('net') !== 'local' && !options.lag && !options.jitter && !options.stall) return undefined;
  const now = () => performance.now() / 1000;
  const server = new LocalServer(parseMap(arena01), options, now());
  setInterval(() => server.run(now()), 8);
  return server;
}

async function start() {
  keepUpdated();
  const lib = await loadAssets((d, t) => setStatus(`Loading assets: ${d}/${t}`), params.has('assets'));
  let view: { camera: THREE.PerspectiveCamera; update: (dt: number) => void };
  let shell: MobileShell | undefined;
  let game: Game | undefined;
  let stage: ChampionStage | undefined;
  if (params.has('assets')) {
    view = startAssetCheck(lib, scene, setStatus);
  } else {
    stage = new ChampionStage(renderer, lib);
    const playing = (game = new Game(lib, scene, renderer.domElement, overlay, topMiddle, params.has('touch'), setStatus, localServer(), SERVER));
    const mode = choice('mode', PRESETS);
    const champion = choice<ChampionKey>('champion', CHAMPIONS);
    const room = (params.get('room') ?? '').toUpperCase();
    if (/^[A-Z]{4}$/.test(room)) playing.join(room);
    else if (mode || champion) playing.quick(mode ? PRESETS[mode] : undefined, champion);
    else playing.menu();
    shell = new MobileShell(overlay);
    view = playing;
  }
  camera = view.camera;
  const perf = new PerfOverlay(overlay, renderer, quality);
  perf.extra = () => game?.netStats ?? [];
  perf.measured = (window) => game?.measured(window);
  let settings: Settings | undefined;
  if (game && shell) {
    const [playing, phone] = [game, shell];
    settings = new Settings(overlay, {
      leave: () => playing.toLobby(),
      mainMenu: () => playing.menu(),
      results: () => playing.toTable(),
      question: () => playing.leaveQuestion,
      restart: () => playing.rematch(),
      fullscreen: () => phone.toggleFullscreen(),
      debug: (on) => (perf.shown = on),
    });
    game.onPhase = () => settings!.close();
    game.onEscape = () => settings!.toggle();
    game.onBegin = () => {
      settings!.close();
      perf.collapse();
    };
    game.device = () => perf.device();
  }

  const resize = () => {
    view.camera.aspect = window.innerWidth / window.innerHeight;
    view.camera.updateProjectionMatrix();
    applyQuality();
  };
  resize();
  window.addEventListener('resize', resize);

  // Compile every shader now, also of hidden objects, so first uses do not stutter.
  await Promise.all([renderer.compileAsync(scene, view.camera), stage?.compile()]);
  stage?.takeFaces(document.documentElement.style);
  applyQuality();

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((t) => {
    timer.update(t);
    // Below 10 fps, and after coming back to the tab, the game slows down instead of jumping.
    const dt = Math.min(timer.getDelta(), 0.1);
    if (shell?.blocking) {
      game?.idle();
      const models = game?.menuModels;
      if (models) stage!.render(models, dt);
      return perf.pause();
    }
    perf.begin();
    view.update(settings?.open && game?.canPause ? 0 : dt);
    perf.beginRender();
    const models = game?.menuModels;
    if (models) stage!.render(models, dt);
    else renderer.render(scene, view.camera);
    perf.end();
  });
}

start().catch((err) => {
  console.error(err);
  setStatus('');
  const box = document.createElement('div');
  box.className = 'failed';
  const text = document.createElement('p');
  text.textContent = 'The game could not load. Check your internet, then try again.';
  const again = document.createElement('button');
  again.textContent = 'Try again';
  again.onclick = () => location.reload();
  const details = document.createElement('small');
  details.textContent = String(err?.message ?? err);
  box.append(text, again, details);
  overlay.append(box);
});
