import * as THREE from 'three';
import type { AssetLibrary } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { ENEMY_UNITS } from './data/enemies';
import { arena01 } from './data/maps/arena01';
import { ArenaView } from './entities/arena';
import { Unit, type Intent } from './entities/unit';
import { TopDownCamera } from './systems/camera';
import { meleeHits } from './systems/combat';
import type { Input } from './systems/input';
import { parseMap } from './systems/map';
import { Projectiles, shotHeight } from './systems/projectiles';
import { Hud } from './ui/hud';

const CONTROLS = 'Move: <b>WASD</b> | Aim: <b>mouse</b> | Attack: <b>left click</b> | Restart: <b>R</b>';

/** One match: owns the units and runs every system once per frame. */
export class Game {
  private readonly map = parseMap(arena01);
  private readonly arena: ArenaView;
  private readonly view: TopDownCamera;
  private readonly projectiles: Projectiles;
  private readonly hud: Hud;
  private units: Unit[] = [];
  private player!: Unit;

  constructor(
    private readonly lib: AssetLibrary,
    private readonly scene: THREE.Scene,
    private readonly input: Input,
    private readonly champion: ChampionKey,
    private readonly setStatus: (html: string) => void,
    overlay: HTMLElement,
  ) {
    this.arena = new ArenaView(lib, this.map);
    this.projectiles = new Projectiles(lib, (target, damage) => this.damage(target, damage));
    this.hud = new Hud(overlay);
    this.view = new TopDownCamera(this.map.playerSpawn, this.map.halfWidth, this.map.halfDepth);
    scene.add(this.arena.group, this.projectiles.group);
    this.restart();
  }

  get camera(): THREE.PerspectiveCamera {
    return this.view.camera;
  }

  restart(): void {
    this.units.forEach((u) => u.dispose());
    this.projectiles.clear();
    this.player = new Unit(this.lib, CHAMPIONS[this.champion], 'player', this.map.playerSpawn, { x: 0, z: -1 });
    const enemies = this.map.enemySpawns.map(
      (spawn, i) => new Unit(this.lib, ENEMY_UNITS[i % ENEMY_UNITS.length], 'enemy', spawn, { x: 0, z: 1 }),
    );
    this.units = [this.player, ...enemies];
    this.scene.add(...this.units.map((u) => u.root));
    this.setStatus(CONTROLS);
  }

  update(dt: number): void {
    if (this.input.takeRestart()) this.restart();
    const { rocks } = this.map;
    for (const unit of this.units) {
      const others = this.units.filter((u) => u !== unit && u.alive).map((u) => u.body);
      const intent = unit === this.player ? this.playerIntent() : this.enemyIntent(unit);
      if (unit.update(intent, rocks, others, dt)) this.strike(unit);
    }
    this.projectiles.update(dt, rocks, this.units);
    this.units = this.units.filter((u) => {
      if (u.gone) u.dispose();
      return !u.gone;
    });
    this.arena.update(this.player.position, dt);
    this.view.follow(this.player.position, this.input.cursor, dt);
    this.hud.update(this.units, this.camera);
  }

  private playerIntent(): Intent {
    // Aim at weapon height, not at the floor, so shots go to what is under the cursor.
    const point = this.view.pointUnder(this.input.cursor, shotHeight(this.player));
    let aim = this.player.aim;
    if (point) {
      const dx = point.x - this.player.position.x;
      const dz = point.z - this.player.position.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.1) aim = { x: dx / len, z: dz / len };
    }
    return { move: this.input.move(), aim, attack: this.input.takeAttack() };
  }

  /** Enemies are practice targets until the bots arrive in M5. */
  private enemyIntent(unit: Unit): Intent {
    return { move: { x: 0, z: 0 }, aim: unit.aim, attack: false };
  }

  private strike(attacker: Unit): void {
    const attack = attacker.def.basic;
    if (attack.kind === 'projectile') {
      this.projectiles.fire(attacker, attack, this.map.rocks, this.units);
      return;
    }
    for (const target of this.units) {
      if (target.team === attacker.team || !target.alive) continue;
      if (meleeHits(attacker.body, attacker.aim, target.body, attack, this.map.rocks)) {
        this.damage(target, attack.damage);
      }
    }
  }

  private damage(target: Unit, amount: number): void {
    target.takeDamage(amount);
    if (!this.units.some((u) => u.team === 'enemy' && u.alive)) {
      this.setStatus('Both targets down. Press <b>R</b> to restart.');
    }
  }
}
