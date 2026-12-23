import * as THREE from 'three';
import type { ShownUnit } from '../render/matchView';
import { BOXES, LUCKY } from '../data/arena';
import { CHAMPIONS } from '../data/champions';
import type { StatusKind } from '../data/types';
import type { Unit } from '../sim/unit';
import './hud.css';

/** Height above the ground of a normal-size unit's bar. */
const BAR_HEIGHT = 3;
/** The player's bar stays at least this far below the screen's top, px. */
const MIN_TOP = 40;

const TRAPPED = CHAMPIONS.trapper.skill.effect.statuses;
const trapTime = (kind: StatusKind) => TRAPPED.find((s) => s.kind === kind)?.time ?? 1;

/** The statuses that show as an icon, how long each one lasts when it is new, and its picture. */
const BUFFS: readonly { kind: StatusKind; time: number; css: string; path: string }[] = [
  { kind: 'haste', time: BOXES.speed.time, css: 'speed', path: 'M11.5 1 4 11h4.2L6.5 19 16 8h-4.6z' },
  { kind: 'strength', time: BOXES.damage.time, css: 'damage', path: 'M10 0l2 3v8h3v2.4h-3.4V19H8.4v-5.6H5V11h3V3z' },
  { kind: 'reload', time: BOXES.ammo.time, css: 'reload', path: 'M1.5 18V7L4 2.5 6.5 7v11zM7.5 18V7L10 2.5 12.5 7v11zM13.5 18V7L16 2.5 18.5 7v11z' },
  { kind: 'breaker', time: LUCKY.breaker.time, css: 'breaker', path: 'M4 1h9l4 4-3 3-3-3-1.5 1.5L18 15l-3 3-8.5-8.5L5 11 1 7z' },
  { kind: 'poison', time: trapTime('poison'), css: 'poison', path: 'M10 1c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z' },
  { kind: 'slow', time: trapTime('slow'), css: 'slow', path: 'M2 3h5l3 3.5L13 3h5l-8 8zM2 10h5l3 3.5 3-3.5h5l-8 8z' },
];
/** An icon empties in this many steps, so that the page is not touched every frame. */
const STEPS = 30;

interface Bar {
  el: HTMLElement;
  name: HTMLElement;
  hp: HTMLElement;
  ammo: HTMLElement[];
  /** What the bar shows now. The page is only touched when it changes. */
  x: number;
  y: number;
  health: number;
  charge: number;
  /** One for each of BUFFS: the icon, the part of it that empties, and how full it is in steps. */
  buffs: { el: HTMLElement; fill: HTMLElement; left: number }[];
}

/** Name and HP bar in the team colour over every unit in sight, plus ammo pips for the player. */
export class Hud {
  private readonly bars = new Map<Unit, Bar>();
  private readonly point = new THREE.Vector3();
  /** Below all bars, so that in a crowd no name covers the HP of someone else. */
  private readonly names = document.createElement('div');

  constructor(private readonly parent: HTMLElement) {
    parent.append(this.names);
  }

  /** @param names by unit id */
  update(shown: readonly ShownUnit[], names: readonly string[], camera: THREE.Camera): void {
    for (const view of shown) {
      const { unit, at, own } = view;
      const bar = this.bars.get(unit) ?? this.create(view, names[unit.id]);
      this.point.set(at.x, BAR_HEIGHT * unit.def.scale, at.z).project(camera);
      const x = ((this.point.x + 1) / 2) * window.innerWidth;
      let y = ((1 - this.point.y) / 2) * window.innerHeight;
      if (own) y = Math.max(y, MIN_TOP);
      if (!(Math.abs(x - bar.x) < 0.05 && Math.abs(y - bar.y) < 0.05)) {
        bar.x = x;
        bar.y = y;
        const at = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        bar.el.style.transform = `${at} translateY(-100%)`;
        bar.name.style.transform = `${at} translate(-50%, -100%)`;
      }
      if (unit.hp !== bar.health) {
        bar.health = unit.hp;
        bar.hp.style.transform = `scaleX(${unit.hp / unit.def.hp})`;
      }
      this.showAmmo(bar, unit);
      this.showBuffs(bar, unit);
    }
    if (this.bars.size > shown.length) this.removeHidden(shown);
  }

  private showAmmo(bar: Bar, { attack }: Unit): void {
    const charge = attack.ammo + attack.recharge;
    if (!bar.ammo.length || charge === bar.charge) return;
    bar.charge = charge;
    bar.ammo.forEach((pip, i) => {
      const fill = Math.min(1, Math.max(0, charge - i));
      pip.style.transform = `scaleX(${fill})`;
      pip.style.opacity = fill === 1 ? '1' : '0.45';
    });
  }

  private showBuffs(bar: Bar, { status, alive }: Unit): void {
    for (let i = 0; i < BUFFS.length; i++) {
      const { kind, time } = BUFFS[i];
      const buff = bar.buffs[i];
      const left = alive ? Math.ceil(Math.min(1, status.left(kind) / time) * STEPS) : 0;
      if (left === buff.left) continue;
      buff.left = left;
      buff.el.hidden = left === 0;
      buff.fill.style.clipPath = `inset(${(100 * (1 - left / STEPS)).toFixed(1)}% 0 0 0)`;
    }
  }

  private removeHidden(shown: readonly ShownUnit[]): void {
    for (const [unit, bar] of this.bars) {
      if (shown.some((s) => s.unit === unit)) continue;
      bar.el.remove();
      bar.name.remove();
      this.bars.delete(unit);
    }
  }

  private create({ unit, color, own }: ShownUnit, text: string): Bar {
    const name = document.createElement('div');
    name.className = own ? 'unit-name own' : 'unit-name';
    name.textContent = text;
    this.names.append(name);
    const pips = own ? (unit.def.basic.ammo?.max ?? 0) : 0;
    const el = document.createElement('div');
    el.className = own ? 'unit-bar own' : 'unit-bar';
    el.style.setProperty('--team', `#${new THREE.Color(color).getHexString()}`);
    el.innerHTML =
      '<div class="hp"><div></div></div>' +
      (pips ? `<div class="ammo">${'<div><div></div></div>'.repeat(pips)}</div>` : '') +
      `<div class="buffs">${BUFFS.map(({ css, path }) => {
        const icon = `<svg viewBox="0 0 20 20"><path d="${path}"/></svg>`;
        return `<div class="buff ${css}" hidden>${icon}<div>${icon}</div></div>`;
      }).join('')}</div>`;
    this.parent.append(el);
    const bar: Bar = {
      x: NaN,
      y: NaN,
      health: NaN,
      charge: NaN,
      el,
      name,
      hp: el.querySelector<HTMLElement>('.hp > div')!,
      buffs: [...el.querySelectorAll<HTMLElement>('.buff')].map((b) => ({ el: b, fill: b.querySelector<HTMLElement>('div')!, left: 0 })),
      ammo: [...el.querySelectorAll<HTMLElement>('.ammo > div > div')],
    };
    this.bars.set(unit, bar);
    return bar;
  }
}
