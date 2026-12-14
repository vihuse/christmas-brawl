import * as THREE from 'three';
import type { ShownUnit } from '../render/matchView';
import type { Unit } from '../sim/unit';
import './hud.css';

/** Height above the ground of a normal-size unit's bar. */
const BAR_HEIGHT = 3;
/** The player's bar stays at least this far below the screen's top, px. */
const MIN_TOP = 26;

interface Bar {
  el: HTMLElement;
  hp: HTMLElement;
  ammo: HTMLElement[];
  /** What the bar shows now. The page is only touched when it changes. */
  x: number;
  y: number;
  health: number;
  charge: number;
}

/** HP bar in the team colour over every unit in sight, plus ammo pips for the player. */
export class Hud {
  private readonly bars = new Map<Unit, Bar>();
  private readonly point = new THREE.Vector3();

  constructor(private readonly parent: HTMLElement) {}

  update(shown: readonly ShownUnit[], camera: THREE.Camera): void {
    for (const view of shown) {
      const { unit, at, own } = view;
      const bar = this.bars.get(unit) ?? this.create(view);
      this.point.set(at.x, BAR_HEIGHT * unit.def.scale, at.z).project(camera);
      const x = ((this.point.x + 1) / 2) * window.innerWidth;
      let y = ((1 - this.point.y) / 2) * window.innerHeight;
      if (own) y = Math.max(y, MIN_TOP);
      if (!(Math.abs(x - bar.x) < 0.05 && Math.abs(y - bar.y) < 0.05)) {
        bar.x = x;
        bar.y = y;
        bar.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-100%)`;
      }
      if (unit.hp !== bar.health) {
        bar.health = unit.hp;
        bar.hp.style.transform = `scaleX(${unit.hp / unit.def.hp})`;
      }
      this.showAmmo(bar, unit);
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

  private removeHidden(shown: readonly ShownUnit[]): void {
    for (const [unit, bar] of this.bars) {
      if (shown.some((s) => s.unit === unit)) continue;
      bar.el.remove();
      this.bars.delete(unit);
    }
  }

  private create({ unit, color, own }: ShownUnit): Bar {
    const pips = own ? (unit.def.basic.ammo?.max ?? 0) : 0;
    const el = document.createElement('div');
    el.className = own ? 'unit-bar own' : 'unit-bar';
    el.style.setProperty('--team', `#${new THREE.Color(color).getHexString()}`);
    el.innerHTML =
      '<div class="hp"><div></div></div>' +
      (pips ? `<div class="ammo">${'<div><div></div></div>'.repeat(pips)}</div>` : '');
    this.parent.append(el);
    const bar: Bar = {
      x: NaN,
      y: NaN,
      health: NaN,
      charge: NaN,
      el,
      hp: el.querySelector<HTMLElement>('.hp > div')!,
      ammo: [...el.querySelectorAll<HTMLElement>('.ammo > div > div')],
    };
    this.bars.set(unit, bar);
    return bar;
  }
}
