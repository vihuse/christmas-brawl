// The champions of the menus: small live models that turn slowly. The game's own renderer draws
// them straight into windows of the page, places without a background, so there is no second
// WebGL context and no copying. The arena is not drawn meanwhile.
import * as THREE from 'three';
import { getClip, instantiateCharacter, type AssetLibrary } from '../assets/loader';
import { animName } from '../assets/manifest';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { OUTLINE_LAYER } from './toon';
import { dressUnit, plainLook } from './unitMaterial';

/** Behind the menus. */
const BACKGROUND = 0x2c2644;
const STAND = { color: 0x5a5185, picked: 0xffd23f, radius: 0.95 };
/** Seconds for one turn, and how far each champion is ahead of the one before. */
const TURN_TIME = 14;
const AHEAD = 0.5;
/** Seconds between two pictures. Enough for a slow turn, and half the work for a phone. */
const FRAME = 1 / 30;
const FOV = 26;
/** Pictures of the faces, for places too small for a live model. */
const FACE = { size: 96, fov: 11, height: 1.5, color: 0x6f64a8 };
/** Narrower windows than this show more height instead of cutting off arms. */
const NARROWEST = 1;

export class ChampionStage {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
  private readonly actors = new Map<string, { root: THREE.Object3D; mixer: THREE.AnimationMixer }>();
  private readonly stand = new THREE.MeshBasicMaterial({ color: STAND.color });
  private readonly size = new THREE.Vector2();
  private time = 0;
  private waited = 0;
  private drawn: readonly HTMLElement[] | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer, lib: AssetLibrary) {
    renderer.setClearColor(BACKGROUND, 1);
    this.scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8f7f9a, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(-2, 4, 5);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(STAND.radius, STAND.radius, 0.08, 32), this.stand);
    stand.position.y = -0.05;
    this.scene.add(sun, stand);
    this.camera.position.set(0, 2.3, 6.6);
    this.camera.lookAt(0, 1.1, 0);
    this.camera.layers.enable(OUTLINE_LAYER);
    for (const key of Object.keys(CHAMPIONS) as ChampionKey[]) {
      const { asset } = CHAMPIONS[key];
      const { root, mixer } = instantiateCharacter(lib, asset);
      dressUnit(root, plainLook());
      mixer.clipAction(getClip(lib, animName(asset, 'idle'))).play();
      this.scene.add(root);
      this.actors.set(key, { root, mixer });
    }
  }

  /** Before the first picture, so that it does not stutter. */
  compile(): Promise<unknown> {
    return this.renderer.compileAsync(this.scene, this.camera);
  }

  /**
   * Takes a picture of each face, as `--face-tank` and so on for the style sheets. Once, after
   * loading. The caller sets the size of the renderer again afterwards.
   */
  takeFaces(style: CSSStyleDeclaration): void {
    const { renderer, stand } = this;
    const camera = new THREE.PerspectiveCamera(FACE.fov, 1, 0.1, 50);
    camera.position.set(0.9, 2.1, 6.4);
    camera.lookAt(0, FACE.height, 0);
    camera.layers.enable(OUTLINE_LAYER);
    renderer.setPixelRatio(1);
    renderer.setSize(FACE.size, FACE.size, false);
    renderer.setClearColor(FACE.color, 1);
    stand.visible = false;
    for (const [key, { root, mixer }] of this.actors) {
      for (const actor of this.actors.values()) actor.root.visible = actor.root === root;
      root.rotation.y = 0;
      mixer.update(0.3);
      renderer.render(this.scene, camera);
      // Read at once: the browser clears the canvas after this frame.
      style.setProperty(`--face-${key}`, `url(${renderer.domElement.toDataURL('image/png')})`);
    }
    stand.visible = true;
    renderer.setClearColor(BACKGROUND, 1);
  }

  /** @param windows elements with `data-champion`, and the class `on` around the picked one */
  render(windows: readonly HTMLElement[], dt: number): void {
    this.waited += dt;
    if (this.waited < FRAME && windows === this.drawn) return;
    this.time += this.waited;
    for (const { mixer } of this.actors.values()) mixer.update(this.waited);
    this.waited = 0;
    this.drawn = windows;

    const { renderer, camera } = this;
    const { x: width, y: height } = renderer.getSize(this.size);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const el of windows) {
      const box = el.getBoundingClientRect();
      const actor = this.actors.get(el.dataset.champion!);
      if (!actor || !box.width || !box.height) continue;
      let i = 0;
      for (const { root } of this.actors.values()) {
        root.visible = root === actor.root;
        root.rotation.y = (this.time / TURN_TIME) * 2 * Math.PI - AHEAD * i++;
      }
      this.stand.color.set(el.parentElement!.classList.contains('on') ? STAND.picked : STAND.color);
      camera.aspect = box.width / box.height;
      camera.zoom = Math.min(1, camera.aspect / NARROWEST);
      camera.updateProjectionMatrix();
      renderer.setViewport(box.left, height - box.bottom, box.width, box.height);
      renderer.setScissor(box.left, height - box.bottom, box.width, box.height);
      renderer.render(this.scene, camera);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
  }
}
