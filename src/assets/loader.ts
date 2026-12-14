import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  ANIMATION_FILES,
  CHARACTERS,
  COMBAT,
  DEFAULT_ANIMS,
  ENEMIES,
  FOREST,
  VFX,
  WEAPONS,
  type CharacterAsset,
  type ForestKey,
  type VfxKey,
  type WeaponKey,
} from './manifest';
import { mergeCharacter } from './mergeCharacter';

const gltfLoader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();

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

export async function loadAssets(onProgress?: (done: number, total: number) => void): Promise<AssetLibrary> {
  const characterUrls = [...Object.values(CHARACTERS), ...Object.values(ENEMIES)].map((c) => c.url);
  const weaponEntries = Object.entries(WEAPONS) as [WeaponKey, string][];
  const forestEntries = Object.entries(FOREST) as [ForestKey, string][];
  const vfxEntries = Object.entries(VFX) as [VfxKey, string][];
  const total =
    ANIMATION_FILES.length + characterUrls.length + weaponEntries.length + forestEntries.length + vfxEntries.length;
  let done = 0;
  const tick = <T>(p: Promise<T>) => p.then((v) => (onProgress?.(++done, total), v));

  const [animGltfs, charGltfs, weaponGltfs, forestGltfs, textures] = await Promise.all([
    Promise.all(ANIMATION_FILES.map((u) => tick(gltfLoader.loadAsync(u)))),
    Promise.all(characterUrls.map((u) => tick(gltfLoader.loadAsync(u)))),
    Promise.all(weaponEntries.map(([, u]) => tick(gltfLoader.loadAsync(u)))),
    Promise.all(forestEntries.map(([, u]) => tick(gltfLoader.loadAsync(u)))),
    Promise.all(vfxEntries.map(([, u]) => tick(textureLoader.loadAsync(u)))),
  ]);

  const clips = new Map<string, THREE.AnimationClip>();
  for (const g of animGltfs) for (const c of g.animations) clips.set(c.name, c);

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
  validateManifest(lib);
  return lib;
}

/** Fail loudly if the manifest names a clip or bone the files don't have. */
function validateManifest(lib: AssetLibrary): void {
  const missing: string[] = [];
  const assets: CharacterAsset[] = [...Object.values(CHARACTERS), ...Object.values(ENEMIES)];
  const clipNames = new Set<string>(Object.values(DEFAULT_ANIMS));
  for (const steps of Object.values(COMBAT)) for (const s of steps) clipNames.add(s.clip);
  for (const a of assets) for (const n of Object.values(a.anims ?? {})) clipNames.add(n);
  for (const n of clipNames) if (!lib.clips.has(n)) missing.push(`clip "${n}"`);
  for (const a of assets) {
    const scene = lib.models.get(a.url)!.scene;
    for (const att of a.attachments) {
      if (!findBone(scene, att.bone)) missing.push(`bone "${att.bone}" in ${a.url}`);
    }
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
  mergeCharacter(root, weapons);
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return root;
}

export function getClip(lib: AssetLibrary, name: string): THREE.AnimationClip {
  const c = lib.clips.get(name);
  if (!c) throw new Error(`Clip not found: ${name}`);
  return c;
}
