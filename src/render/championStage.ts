// The champions of the menus: small live models that face the player. The game's own renderer draws
// them straight into windows of the page, places without a background, so there is no second
// WebGL context and no copying. The arena is not drawn meanwhile.
import * as THREE from 'three';
import { instantiateCharacter, type AssetLibrary } from '../assets/loader';
import { animName, COMBAT } from '../assets/manifest';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import type { UnitDef } from '../data/types';
import { Animator } from './animator';
import { OUTLINE_LAYER } from './toon';
import { dressUnit, plainLook } from './unitMaterial';

/** Behind the menus. */
const BACKGROUND = 0x2c2644;
/** Seconds between two pictures. Enough for them, and half the work for a phone. */
const FRAME = 1 / 30;
/**
 * What a window shows at least, in units, around this height. More of them only if its shape asks for it.
 * The hat of the Necromancer is the tallest and widest, also in his attack: it needs all of this. Weapons may stick out at the sides.
 */
const SHOWN = { width: 2, height: 2.78, middle: 1.32 };
const DISTANCE = 7;
/** Pictures of the faces, for places too small for a live model. */
const FACE = { size: 96, fov: 11, height: 1.5, color: 0x6f64a8 };

interface Actor {
  def: UnitDef;
  root: THREE.Object3D;
  animator: Animator;
}

export class ChampionStage {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private readonly actors = new Map<string, Actor>();
  private readonly size = new THREE.Vector2();
  private waited = 0;
  private drawn: readonly HTMLElement[] | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer, lib: AssetLibrary) {
    renderer.setClearColor(BACKGROUND, 1);
    this.scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8f7f9a, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(-2, 4, 5);
    this.scene.add(sun);
    this.camera.position.set(0, SHOWN.middle + 1, DISTANCE);
    this.camera.lookAt(0, SHOWN.middle, 0);
    this.camera.layers.enable(OUTLINE_LAYER);
    for (const key of Object.keys(CHAMPIONS) as ChampionKey[]) {
      const def: UnitDef = CHAMPIONS[key];
      const inst = instantiateCharacter(lib, def.asset);
      dressUnit(inst.root, plainLook());
      this.scene.add(inst.root);
      this.actors.set(key, { def, root: inst.root, animator: new Animator(lib, inst) });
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
    const { renderer } = this;
    const camera = new THREE.PerspectiveCamera(FACE.fov, 1, 0.1, 50);
    camera.position.set(0.9, 2.1, 6.4);
    camera.lookAt(0, FACE.height, 0);
    camera.layers.enable(OUTLINE_LAYER);
    renderer.setPixelRatio(1);
    renderer.setSize(FACE.size, FACE.size, false);
    renderer.setClearColor(FACE.color, 1);
    for (const [key, actor] of this.actors) {
      this.showOnly(actor);
      this.move(actor, 0.3);
      renderer.render(this.scene, camera);
      // Read at once: the browser clears the canvas after this frame.
      style.setProperty(`--face-${key}`, `url(${renderer.domElement.toDataURL('image/png')})`);
    }
    renderer.setClearColor(BACKGROUND, 1);
  }

  /** @param windows elements with `data-champion`. One with `data-attack` too wants its attack, once: this takes the mark away */
  render(windows: readonly HTMLElement[], dt: number): void {
    this.waited += dt;
    if (this.waited < FRAME && windows === this.drawn) return;
    for (const el of windows) {
      if (el.dataset.attack === undefined) continue;
      delete el.dataset.attack;
      this.attack(this.actors.get(el.dataset.champion!));
    }
    for (const actor of this.actors.values()) this.move(actor, this.waited);
    this.waited = 0;
    this.drawn = windows;

    const { renderer, camera } = this;
    const { x: width, y: height } = renderer.getSize(this.size);
    // The arena left its own colour, and a lobby without models would keep that.
    renderer.setClearColor(BACKGROUND, 1);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const el of windows) {
      const box = el.getBoundingClientRect();
      const actor = this.actors.get(el.dataset.champion!);
      if (!actor || !box.width || !box.height) continue;
      this.showOnly(actor);
      camera.aspect = box.width / box.height;
      const shown = Math.max(SHOWN.height, SHOWN.width / camera.aspect);
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(shown / 2 / DISTANCE));
      camera.updateProjectionMatrix();
      renderer.setViewport(box.left, height - box.bottom, box.width, box.height);
      renderer.setScissor(box.left, height - box.bottom, box.width, box.height);
      renderer.render(this.scene, camera);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
  }

  private showOnly(actor: Actor): void {
    for (const { root } of this.actors.values()) root.visible = root === actor.root;
  }

  private move({ def, animator }: Actor, dt: number): void {
    animator.loop(animName(def.asset, 'idle'));
    animator.update(dt);
  }

  /** The same as in a match. */
  private attack(actor: Actor | undefined): void {
    if (!actor) return;
    const { asset, basic } = actor.def;
    actor.animator.act(COMBAT[asset.basic][0].clip, basic.animFrom, basic.animSpeed);
  }
}
