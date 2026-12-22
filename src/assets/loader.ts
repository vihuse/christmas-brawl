import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  CHARACTERS,
  CLIPS_FILE,
  ENEMIES,
  FOREST,
  HELPERS,
  VFX,
  WEAPONS,
  usedClips,
  type CharacterAsset,
  type ForestKey,
  type VfxKey,
  type WeaponKey,
} from './manifest';
import { mergeCharacter } from './mergeCharacter';
import { inPicture, onSkeleton, paintTogether } from './repaint';
import { freshUrl, RETRY_AFTER, withRetries } from './retry';

const gltfLoader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();

/** After the first failure all files are asked for past the caches, also those that a model names. */
let failedAt = 0;
THREE.DefaultLoadingManager.setURLModifier((url) => (failedAt ? freshUrl(url, failedAt) : url));

/** A model with everything it needs. */
async function loadModel(url: string): Promise<GLTF> {
  const gltf = await gltfLoader.loadAsync(url);
  // The loader only warns about a missing picture, and the model would be white.
  const pictures: unknown[] = gltf.parser.json.textures ?? [];
  const found = await Promise.all(pictures.map((_, i) => gltf.parser.getDependency('texture', i)));
  if (found.some((texture) => !texture)) throw new Error(`Picture missing for ${url}`);
  return gltf;
}

/** Everything loaded once at startup; instances are cloned from here. */
export interface AssetLibrary {
  clips: Map<string, THREE.AnimationClip>;
  models: Map<string, GLTF>; // keyed by url
  weapons: Map<WeaponKey, THREE.Object3D>;
  forest: Map<ForestKey, THREE.Object3D>;
  textures: Map<VfxKey, THREE.Texture>;
  /** Characters with their weapons, merged into one mesh. Filled on first use. */
  merged: Map<CharacterAsset, THREE.Object3D>;
}

/** What the game uses. */
const PRESENT: readonly CharacterAsset[] = [...Object.values(CHARACTERS), ...Object.values(HELPERS)];
const held = (assets: readonly CharacterAsset[]) => assets.flatMap((a) => a.attachments.map((at) => at.weapon));
/** What only future units use. */
const LATER: ReadonlySet<string> = new Set(held(Object.values(ENEMIES)).filter((w) => !held(PRESENT).includes(w)));

/** @param all also what the game does not use yet, for `?assets` */
export async function loadAssets(onProgress?: (done: number, total: number) => void, all = false): Promise<AssetLibrary> {
  const characters: CharacterAsset[] = [...PRESENT, ...(all ? Object.values(ENEMIES) : [])];
  const characterUrls = [...new Set(characters.flatMap((c) => (c.borrows ? [c.url, c.borrows.url] : [c.url])))];
  const weaponEntries = (Object.entries(WEAPONS) as [WeaponKey, string][]).filter(([key]) => all || !LATER.has(key));
  const forestEntries = Object.entries(FOREST) as [ForestKey, string][];
  const vfxEntries = all ? (Object.entries(VFX) as [VfxKey, string][]) : [];
  const total =
    1 + characterUrls.length + weaponEntries.length + forestEntries.length + vfxEntries.length;
  let done = 0;
  let failed = false;
  const tick = <T>(url: string, load: () => Promise<T>) =>
    withRetries(load, RETRY_AFTER, () => (failedAt = Date.now())).then(
      (v) => {
        // The others that still arrive must not write over the error.
        if (!failed) onProgress?.(++done, total);
        return v;
      },
      (cause: unknown) => {
        failed = true;
        throw new Error(`Could not load ${url}`, { cause });
      },
    );

  const [animations, charGltfs, weaponGltfs, forestGltfs, textures] = await Promise.all([
    tick(CLIPS_FILE, () => loadModel(CLIPS_FILE)),
    Promise.all(characterUrls.map((u) => tick(u, () => loadModel(u)))),
    Promise.all(weaponEntries.map(([, u]) => tick(u, () => loadModel(u)))),
    Promise.all(forestEntries.map(([, u]) => tick(u, () => loadModel(u)))),
    Promise.all(vfxEntries.map(([, u]) => tick(u, () => textureLoader.loadAsync(u)))),
  ]);

  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of animations.animations) clips.set(c.name, c);

  const models = new Map<string, GLTF>();
  characterUrls.forEach((u, i) => models.set(u, charGltfs[i]));

  const weapons = new Map<WeaponKey, THREE.Object3D>();
  weaponEntries.forEach(([k], i) => weapons.set(k, weaponGltfs[i].scene));

  const forest = new Map<ForestKey, THREE.Object3D>();
  forestEntries.forEach(([k], i) => forest.set(k, forestGltfs[i].scene));

  const tex = new Map<VfxKey, THREE.Texture>();
  vfxEntries.forEach(([k], i) => {
    textures[i].colorSpace = THREE.SRGBColorSpace;
    tex.set(k, textures[i]);
  });

  const lib = { clips, models, weapons, forest, textures: tex, merged: new Map() };
  validateManifest(lib, characters);
  return lib;
}

/** Fail loudly if the manifest names a clip or bone the files don't have. */
function validateManifest(lib: AssetLibrary, assets: readonly CharacterAsset[]): void {
  const missing: string[] = [];
  for (const n of usedClips(assets)) if (!lib.clips.has(n)) missing.push(`clip "${n}"`);
  for (const a of assets) {
    const scene = lib.models.get(a.url)!.scene;
    for (const att of a.attachments) {
      if (!findBone(scene, att.bone)) missing.push(`bone "${att.bone}" in ${a.url}`);
    }
    const parts = [[a.url, a.without ?? []], [a.borrows?.url ?? '', a.borrows?.parts ?? []]] as const;
    for (const [url, names] of parts) for (const n of names) if (!lib.models.get(url)!.scene.getObjectByName(n)) missing.push(`mesh "${n}" in ${url}`);
  }
  if (missing.length) throw new Error(`Asset manifest mismatch: ${missing.join(', ')}`);
}

/** GLTFLoader sanitizes node names ("handslot.r" -> "handslotr"), so look up both. */
export function findBone(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  return (
    root.getObjectByName(name) ?? root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name))
  );
}

/** A ready-to-use animated instance of a character asset. */
export interface CharacterInstance {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
}

/** Copies share their geometry. */
export function instantiateCharacter(lib: AssetLibrary, asset: CharacterAsset): CharacterInstance {
  let model = lib.merged.get(asset);
  if (!model) lib.merged.set(asset, (model = buildCharacter(lib, asset)));
  const root = SkeletonUtils.clone(model);
  return { root, mixer: new THREE.AnimationMixer(root) };
}

function buildCharacter(lib: AssetLibrary, asset: CharacterAsset): THREE.Object3D {
  const src = lib.models.get(asset.url);
  if (!src) throw new Error(`Model not loaded: ${asset.url}`);
  const root = SkeletonUtils.clone(src.scene);
  const weapons = asset.attachments.map((att) => {
    const bone = findBone(root, att.bone);
    const weapon = lib.weapons.get(att.weapon);
    if (!bone || !weapon) throw new Error(`Cannot attach ${att.weapon} to ${att.bone}`);
    const model = weapon.clone();
    model.rotation.y = att.rotY ?? 0;
    return { model, bone };
  });
  for (const name of asset.without ?? []) root.getObjectByName(name)!.removeFromParent();
  if (asset.dyes || asset.borrows) repaint(lib, asset, root, weapons.map((w) => w.model));
  mergeCharacter(root, weapons);
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return root;
}

/** New colours, and parts of another character, before everything becomes one mesh. */
function repaint(lib: AssetLibrary, { borrows, dyes }: CharacterAsset, root: THREE.Object3D, weapons: readonly THREE.Object3D[]): void {
  const body: THREE.SkinnedMesh[] = [];
  const held: THREE.Mesh[] = [];
  root.traverse((o) => void ((o as THREE.SkinnedMesh).isSkinnedMesh && body.push(o as THREE.SkinnedMesh)));
  root.traverse((o) => void ((o as THREE.Mesh).isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh && held.push(o as THREE.Mesh)));
  for (const w of weapons) w.traverse((o) => void ((o as THREE.Mesh).isMesh && held.push(o as THREE.Mesh)));
  const [first] = body;
  const others = (borrows?.parts ?? []).map((n) => lib.models.get(borrows!.url)!.scene.getObjectByName(n) as THREE.SkinnedMesh);
  const mapOf = (m: THREE.Mesh) => (m.material as THREE.MeshStandardMaterial).map!;
  const paints = [{ map: mapOf(first), dyes }, ...(others.length ? [{ map: mapOf(others[0]), dyes: borrows!.dyes }] : [])];
  const material = (first.material as THREE.MeshStandardMaterial).clone();
  material.map = paintTogether(paints);
  for (const m of [...body, ...held]) m.geometry = inPicture(m.geometry, 0, paints.length);
  for (const part of others) {
    const copy = new THREE.SkinnedMesh(inPicture(onSkeleton(part, first.skeleton), 1, paints.length), material);
    copy.bind(first.skeleton, first.bindMatrix);
    first.parent!.add(copy);
  }
  first.material = material;
}

export function getClip(lib: AssetLibrary, name: string): THREE.AnimationClip {
  const c = lib.clips.get(name);
  if (!c) throw new Error(`Clip not found: ${name}`);
  return c;
}
