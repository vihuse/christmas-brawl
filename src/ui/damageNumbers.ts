import * as THREE from 'three';
import type { ShownHit } from '../render/matchView';
import './damageNumbers.css';

/** At most this many at once; the oldest one gives way. */
const POOL = 16;
const LIFE = 0.75;
/** Height above the ground where a number starts over a normal-size unit, and how far it rises. */
const START = 1.9;
const RISE = 1.5;
/** Numbers grow with the damage, up to this much. */
const BIG_HIT = 50;

interface Entry {
  el: HTMLElement;
  left: number;
  x: number;
  y: number;
  z: number;
  size: number;
}

/** Damage that floats up from the unit that took it. Red over the player's unit, white over others. */
export class DamageNumbers {
  private readonly entries: Entry[];
  private readonly point = new THREE.Vector3();
  private next = 0;

  constructor(parent: HTMLElement) {
    this.entries = Array.from({ length: POOL }, () => {
      const el = document.createElement('div');
      el.className = 'damage';
      el.hidden = true;
      parent.append(el);
      return { el, left: 0, x: 0, y: 0, z: 0, size: 1 };
    });
  }

  update(hits: readonly ShownHit[], camera: THREE.Camera, dt: number): void {
    for (const hit of hits) this.show(hit);
    for (const entry of this.entries) {
      if (entry.left <= 0) continue;
      entry.left -= dt;
      if (entry.left <= 0) {
        entry.el.hidden = true;
        continue;
      }
      const age = 1 - entry.left / LIFE;
      const { x, y, z } = this.point.set(entry.x, entry.y + RISE * (1 - (1 - age) ** 2), entry.z).project(camera);
      if (z > 1) continue;
      const left = ((x + 1) / 2) * window.innerWidth;
      const top = ((1 - y) / 2) * window.innerHeight;
      // Pops in a bit too big, then settles.
      const size = entry.size * (1 + 0.6 * Math.max(0, 1 - age * 6));
      entry.el.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(-50%, -50%) scale(${size.toFixed(2)})`;
      entry.el.style.opacity = Math.min(1, (1 - age) * 3).toFixed(2);
    }
  }

  clear(): void {
    for (const entry of this.entries) {
      entry.left = 0;
      entry.el.hidden = true;
    }
  }

  private show({ at, scale, amount, own }: ShownHit): void {
    const entry = this.entries[this.next];
    this.next = (this.next + 1) % POOL;
    const blocked = amount <= 0;
    entry.el.textContent = blocked ? 'Blocked' : String(Math.max(1, Math.round(amount)));
    entry.el.className = `damage ${blocked ? 'blocked' : own ? 'own' : ''}`;
    entry.el.hidden = false;
    entry.left = LIFE;
    // A bit to one side each time, so that quick hits do not cover each other.
    entry.x = at.x + ((this.next % 3) - 1) * 0.55;
    entry.y = START * scale;
    entry.z = at.z;
    entry.size = blocked ? 0.75 : 0.85 + 0.6 * Math.min(1, amount / BIG_HIT);
  }
}
