import type * as THREE from 'three';
import type { AssetLibrary } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { ENEMY_UNITS } from './data/enemies';
import { arena01 } from './data/maps/arena01';
import { Controls } from './input/controls';
import { rangeProblems } from './render/framing';
import { MatchView } from './render/matchView';
import { parseMap } from './sim/map';
import { World } from './sim/world';
import { Hud } from './ui/hud';

const KEYS =
  'Move: <b>WASD</b> | Aim: <b>mouse</b> | Attack: <b>left click</b> | Skill: <b>E</b> or <b>right click</b> | Restart: <b>R</b>';

/**
 * Connects the three parts of the client: Controls make an Intent, the World
 * applies it, MatchView and Hud show the result. Rules belong in src/sim.
 */
export class Game {
  private readonly map = parseMap(arena01);
  private readonly controls: Controls;
  private readonly view: MatchView;
  private readonly hud: Hud;
  private world: World;
  private status?: string;

  constructor(
    lib: AssetLibrary,
    scene: THREE.Scene,
    surface: HTMLElement,
    overlay: HTMLElement,
    private readonly champion: ChampionKey,
    forceTouch: boolean,
    private readonly setStatus: (html: string) => void,
  ) {
    for (const problem of rangeProblems(Object.values(CHAMPIONS))) console.warn(problem);
    this.world = this.newWorld();
    this.controls = new Controls(surface, overlay, CHAMPIONS[champion], forceTouch);
    this.view = new MatchView(lib, scene, this.world);
    this.hud = new Hud(overlay);
  }

  get camera(): THREE.PerspectiveCamera {
    return this.view.camera;
  }

  restart(): void {
    this.world = this.newWorld();
    this.view.show(this.world);
  }

  update(dt: number): void {
    if (this.controls.takeRestart()) this.restart();
    const input = this.controls.read(this.world, (cursor) => this.view.aimPoint(cursor));
    const events = this.world.step(new Map([[this.world.player.id, input.intent]]), dt);
    this.view.update(events, input.look, input.aiming, dt);
    this.hud.update(this.world.units, this.camera);
    this.updateStatus();
  }

  private newWorld(): World {
    return new World(this.map, CHAMPIONS[this.champion], ENEMY_UNITS);
  }

  private updateStatus(): void {
    const touch = this.controls.isTouch;
    let html = touch ? '' : KEYS;
    if (this.world.result === 'won') html = `Both targets down. ${touch ? 'Tap ↻' : 'Press <b>R</b>'} to restart.`;
    if (html === this.status) return;
    this.status = html;
    this.setStatus(html);
  }
}
