import * as THREE from 'three';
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
}

/** HP bar over every living unit, plus ammo pips for the player. */
export class Hud {
  private readonly bars = new Map<Unit, Bar>();
  private readonly point = new THREE.Vector3();

  constructor(private readonly parent: HTMLElement) {}

  update(units: readonly Unit[], camera: THREE.Camera): void {
    for (const [unit, bar] of this.bars) {
      if (unit.alive && units.includes(unit)) continue;
      bar.el.remove();
      this.bars.delete(unit);
    }
    for (const unit of units) {
      if (!unit.alive) continue;
      const bar = this.bars.get(unit) ?? this.create(unit);
      this.point.set(unit.x, BAR_HEIGHT * unit.def.scale, unit.z).project(camera);
      const x = ((this.point.x + 1) / 2) * window.innerWidth;
      let y = ((1 - this.point.y) / 2) * window.innerHeight;
      if (unit.team === 'player') y = Math.max(y, MIN_TOP);
      bar.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-100%)`;
      bar.hp.style.transform = `scaleX(${unit.hp / unit.def.hp})`;
      bar.ammo.forEach((pip, i) => {
        const fill = i < unit.attack.ammo ? 1 : i === unit.attack.ammo ? unit.attack.recharge : 0;
        pip.style.transform = `scaleX(${fill})`;
        pip.style.opacity = fill === 1 ? '1' : '0.45';
      });
    }
  }

  private create(unit: Unit): Bar {
    const pips = unit.team === 'player' ? (unit.def.basic.ammo?.max ?? 0) : 0;
    const el = document.createElement('div');
    el.className = `unit-bar ${unit.team}`;
    el.innerHTML =
      '<div class="hp"><div></div></div>' +
      (pips ? `<div class="ammo">${'<div><div></div></div>'.repeat(pips)}</div>` : '');
    this.parent.append(el);
    const bar: Bar = {
      el,
      hp: el.querySelector<HTMLElement>('.hp > div')!,
      ammo: [...el.querySelectorAll<HTMLElement>('.ammo > div > div')],
    };
    this.bars.set(unit, bar);
    return bar;
  }
}
