import * as THREE from 'three';
import { getClip, instantiateCharacter, type AssetLibrary } from '../assets/loader';
import { animName } from '../assets/manifest';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { OUTLINE_LAYER } from './toon';
import { dressUnit, plainLook } from './unitMaterial';

const WIDTH = 360;
const HEIGHT = 400;
const BACKGROUND = 0x6f64a8;

/**
 * Photographs every champion once, for the select screen. Uses the game's own
 * renderer while loading; the caller sets its size again afterwards.
 */
export function takePortraits(renderer: THREE.WebGLRenderer, lib: AssetLibrary): Record<ChampionKey, string> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8f7f9a, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-2, 4, 5);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(26, WIDTH / HEIGHT, 0.1, 50);
  camera.position.set(0.6, 2.2, 6.4);
  camera.lookAt(0, 1.12, 0);
  camera.layers.enable(OUTLINE_LAYER);

  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT, false);
  const shots = Object.entries(CHAMPIONS).map(([key, { asset }]) => {
    const { root, mixer } = instantiateCharacter(lib, asset);
    dressUnit(root, plainLook());
    mixer.clipAction(getClip(lib, animName(asset, 'idle'))).play();
    mixer.update(0.3);
    scene.add(root);
    renderer.render(scene, camera);
    root.removeFromParent();
    // Read at once: the browser clears the canvas after this frame.
    return [key, renderer.domElement.toDataURL('image/jpeg', 0.9)];
  });
  return Object.fromEntries(shots) as Record<ChampionKey, string>;
}
