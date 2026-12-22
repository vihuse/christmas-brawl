// Asset check scene, opened with ?assets. Shows every manifest character with
// its weapons and plays the logical animations and combat clips on them.
import * as THREE from 'three';
import { getClip, instantiateCharacter, type AssetLibrary } from '../assets/loader';
import {
  CHARACTERS,
  COMBAT,
  DEFAULT_ANIMS,
  ENEMIES,
  HELPERS,
  animName,
  type AnimKey,
  type AnimStep,
  type CharacterAsset,
  type CombatKey,
} from '../assets/manifest';

const ONCE: AnimKey[] = ['death', 'spawn'];

/** What each unit plays on a page: null means this character has none. */
interface Page {
  title: string;
  steps: (asset: CharacterAsset) => AnimStep[] | null;
}

const PAGES: Page[] = [
  ...(Object.keys(DEFAULT_ANIMS) as AnimKey[]).map((k) => ({
    title: k,
    steps: (a: CharacterAsset) => [{ clip: animName(a, k), loop: !ONCE.includes(k) }],
  })),
  { title: 'basic', steps: (a) => COMBAT[a.basic] },
  { title: 'skill', steps: (a) => (a.skill ? COMBAT[a.skill] : null) },
  ...(Object.keys(COMBAT) as CombatKey[]).map((k) => ({ title: `slot ${k}`, steps: () => COMBAT[k] })),
];

export function startAssetCheck(
  lib: AssetLibrary,
  scene: THREE.Scene,
  setStatus: (html: string) => void,
): { camera: THREE.PerspectiveCamera; update: (dt: number) => void } {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 4.5, 9);
  camera.lookAt(0, 1, 0);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshStandardMaterial({ color: 0x7fb069 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const entries: [string, CharacterAsset][] = [...Object.entries(CHARACTERS), ...Object.entries(HELPERS), ...Object.entries(ENEMIES)];
  const units = entries.map(([name, asset], i) => {
    const inst = instantiateCharacter(lib, asset);
    inst.root.position.x = (i - (entries.length - 1) / 2) * 2.2;
    scene.add(inst.root);
    const unit = { name, asset, mixer: inst.mixer, steps: [] as AnimStep[], step: 0, left: 0 };
    return unit;
  });
  type ViewUnit = (typeof units)[number];

  const playStep = (u: ViewUnit) => {
    const s = u.steps[u.step];
    const clip = getClip(lib, s.clip);
    const single = u.steps.length === 1;
    u.mixer.stopAllAction();
    const action = u.mixer.clipAction(clip).reset();
    action.setLoop(s.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = true;
    action.time = s.from ?? 0;
    action.play();
    // Replay: a lone looping clip never ends; anything else restarts after a pause.
    u.left = single ? (s.loop ? Infinity : clip.duration + 0.6) : clip.duration - action.time;
  };

  let page = 0;
  const show = (i: number) => {
    page = (i + PAGES.length) % PAGES.length;
    for (const u of units) {
      u.steps = PAGES[page].steps(u.asset) ?? [{ clip: animName(u.asset, 'idle'), loop: true }];
      u.step = 0;
      playStep(u);
    }
    const list = units
      .map((u) => `${u.name}: <code>${PAGES[page].steps(u.asset)?.map((s) => s.clip).join(' → ') ?? 'none'}</code>`)
      .join('<br>');
    setStatus(`<b>${page + 1}/${PAGES.length} ${PAGES[page].title}</b><br>${list}<br><span style="opacity:.7">← / → to switch</span>`);
  };
  show(0);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') show(page + 1);
    else if (e.key === 'ArrowLeft') show(page - 1);
  });

  return {
    camera,
    update: (dt) => {
      for (const u of units) {
        u.mixer.update(dt);
        u.left -= dt;
        if (u.left <= 0) {
          u.step = (u.step + 1) % u.steps.length;
          playStep(u);
        }
      }
    },
  };
}
