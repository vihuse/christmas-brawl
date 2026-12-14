import type * as THREE from 'three';
import type { AssetLibrary } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { arena01 } from './data/maps/arena01';
import { MODES, type ModeKey } from './data/modes';
import { Controls } from './input/controls';
import type { ScreenPoint } from './render/camera';
import { rangeProblems } from './render/framing';
import { MatchView, type ShownUnit } from './render/matchView';
import { FixedClock } from './sim/clock';
import { parseMap } from './sim/map';
import { Match } from './sim/match';
import type { Intent, Unit } from './sim/unit';
import type { SimEvent } from './sim/world';
import { DamageNumbers } from './ui/damageNumbers';
import { Hud } from './ui/hud';
import { Screens, type Portraits } from './ui/screens';
import { SkillIcon } from './ui/skillIcon';

const KEYS =
  'Move: <b>WASD</b> | Aim: <b>mouse</b> | Attack: <b>left click</b> | Special: <b>E</b> or <b>right click</b> | Restart: <b>R</b> | Menu: <b>Esc</b>';
/** The player's team. The menu background also looks from here. */
const TEAM = 1;
/** Time to see the last unit fall before the result covers it. */
const RESULT_DELAY = 1.3;
const NO_UNITS: readonly ShownUnit[] = [];
const PLACES = ['1st', '2nd', '3rd', '4th'];

/** Behind the menus nothing moves; during a match and its result the sim runs. */
type Phase = 'menu' | 'playing' | 'result';

/**
 * Connects the parts of the client: Controls make an Intent, the Match applies
 * it, MatchView and Hud show it, Screens lead from one match to the next.
 * Rules belong in src/sim.
 */
export class Game {
  private readonly map = parseMap(arena01);
  private readonly controls: Controls;
  private readonly view: MatchView;
  private readonly hud: Hud;
  private readonly numbers: DamageNumbers;
  private readonly skillIcon: SkillIcon;
  private readonly screens: Screens;
  private phase: Phase = 'menu';
  private choice: { mode: ModeKey; champion: ChampionKey } = { mode: 'ffa', champion: 'archer' };
  private match: Match;
  private me: Unit;
  private clock = new FixedClock();
  private endedFor = 0;
  /** Seconds left of a hit stop. Only the picture waits: taps are kept for the next step. */
  private frozen = 0;
  private status?: string;
  /** Reused every frame, so that playing makes little garbage. */
  private readonly events: SimEvent[] = [];
  private readonly intents = new Map<number, Intent>();
  private readonly aimPoint = (cursor: ScreenPoint) => this.view.aimPoint(cursor);
  private readonly step = () => {
    const { match, me } = this;
    this.intents.clear();
    this.intents.set(me.id, this.controls.intent(match.world, me, this.aimPoint));
    for (const event of match.step(this.intents)) this.events.push(event);
    this.view.step();
  };

  constructor(
    lib: AssetLibrary,
    scene: THREE.Scene,
    surface: HTMLElement,
    overlay: HTMLElement,
    portraits: Portraits,
    forceTouch: boolean,
    private readonly setStatus: (html: string) => void,
  ) {
    for (const problem of rangeProblems(Object.values(CHAMPIONS))) console.warn(problem);
    this.match = this.newMatch();
    this.me = this.findMe();
    this.controls = new Controls(surface, overlay, forceTouch);
    this.view = new MatchView(lib, scene, this.match.world, this.me.id);
    this.hud = new Hud(overlay);
    this.numbers = new DamageNumbers(overlay);
    this.skillIcon = new SkillIcon(overlay);
    this.screens = new Screens(overlay, portraits);
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || this.phase === 'menu') return;
      if (e.code === 'KeyR') this.rematch();
      if (e.code === 'Escape') this.menu();
    });
  }

  get camera(): THREE.PerspectiveCamera {
    return this.view.camera;
  }

  menu(): void {
    this.numbers.clear();
    this.setPhase('menu');
    this.controls.play(null);
    this.screens.modes((mode) => this.pickChampion(mode));
  }

  start(mode: ModeKey, champion: ChampionKey): void {
    this.choice = { mode, champion };
    this.rematch();
  }

  rematch(): void {
    this.match = this.newMatch();
    this.me = this.findMe();
    this.clock = new FixedClock();
    this.endedFor = 0;
    this.frozen = 0;
    this.numbers.clear();
    this.view.show(this.match.world, this.me.id);
    this.screens.hide();
    this.controls.play(this.me.def);
    this.setPhase('playing');
  }

  update(frameTime: number): void {
    const dt = this.frozen > 0 ? 0 : frameTime;
    this.frozen -= frameTime;
    this.events.length = 0;
    let alpha = 1;
    if (this.phase !== 'menu') {
      alpha = this.clock.advance(dt, this.step);
      this.followMatch(dt);
    }
    const { look, aiming } = this.controls.frame(this.me, this.aimPoint);
    this.view.touch = this.controls.isTouch;
    this.view.update(this.events, look, aiming, dt, alpha);
    if (this.view.hitStop) this.frozen = this.view.hitStop;
    this.numbers.update(this.view.hits, this.camera, dt);
    this.hud.update(this.phase === 'menu' ? NO_UNITS : this.view.shown, this.camera);
    this.skillIcon.update(this.phase === 'playing' && this.me.alive ? this.me : null);
    this.updateStatus();
  }

  /** Hides the controls once the player is out, and shows the result when it is decided. */
  private followMatch(dt: number): void {
    if (this.phase !== 'playing') return;
    if (!this.me.alive) this.controls.play(null);
    if (this.match.world.resultFor(TEAM) === 'playing') return;
    this.endedFor += dt;
    if (this.endedFor >= RESULT_DELAY) this.showResult();
  }

  private showResult(): void {
    const { world } = this.match;
    const result = world.resultFor(TEAM);
    const title = result === 'won' ? 'Victory!' : result === 'draw' ? 'Draw' : 'Defeat';
    const teams = MODES[this.choice.mode].teams.length;
    const detail = teams > 2 ? `You finished ${PLACES[world.places.get(TEAM)! - 1]} of ${teams}` : MODES[this.choice.mode].name;
    this.setPhase('result');
    this.controls.play(null);
    this.screens.result(title, detail, () => this.rematch(), () => this.menu());
  }

  private pickChampion(mode: ModeKey): void {
    this.screens.champions(mode, (champion) => this.start(mode, champion), () => this.menu());
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    document.body.classList.toggle('playing', phase === 'playing');
    document.body.classList.toggle('in-menu', phase === 'menu');
  }

  private newMatch(): Match {
    const { mode, champion } = this.choice;
    return new Match(this.map, MODES[mode], [{ team: TEAM, champion }], Math.floor(Math.random() * 2 ** 31));
  }

  private findMe(): Unit {
    const [id] = this.match.people;
    return this.match.world.units[id];
  }

  private updateStatus(): void {
    let html = '';
    if (this.phase === 'playing') {
      const watching = !this.me.alive && this.match.world.resultFor(TEAM) === 'playing';
      if (watching) html = 'You are out. Watching your team mate.';
      else if (!this.controls.isTouch) html = KEYS;
    }
    if (html === this.status) return;
    this.status = html;
    this.setStatus(html);
  }
}
