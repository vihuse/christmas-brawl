import * as THREE from 'three';
import { CHAMPIONS } from '../data/champions';
import { CHAMPION_KEYS } from '../data/picks';
import { RESPAWN } from '../data/rules';
import type { ShownMate } from '../render/matchView';
import type { Unit } from '../sim/unit';
import { edgeSpot, type Rect } from './edgeSpot';
import './mateFaces.css';

/** What the faces keep clear of. */
const BLOCKS = '.touch-controls .stick, .skill-icon, .mobile-shell .corner button, .perf .line, .status, .respawn-count';
/** Seconds between two looks at where those are: asking the page every frame is slow. */
const LOOK_EVERY = 0.4;
/** The point of a unit that has to be on the screen, above the ground. */
const HEIGHT = 1;
/** Takes any point on the screen past its edge, in the same direction. */
const FAR = 1000;

interface Face {
  el: HTMLElement;
  hp: HTMLElement;
  count: HTMLElement;
  /** What it shows now. The page is only touched when it changes. */
  health: number;
  left: number;
  x: number;
  y: number;
}

/**
 * Small faces at the edge of the screen: team mates who are off it, with their HP, and the dead
 * with their countdown, until their circle is in sight.
 */
export class MateFaces {
  private readonly root = document.createElement('div');
  private readonly faces = new Map<Unit, Face>();
  private readonly point = new THREE.Vector3();
  private blocks: Rect[] = [];
  /** The blocks and the faces placed so far. Reused every frame. */
  private readonly taken: Rect[] = [];
  private screen: Rect = { left: 0, top: 0, right: 0, bottom: 0 };
  private radius = 0;
  private sinceLook = Infinity;

  constructor(private readonly parent: HTMLElement) {
    this.root.className = 'mate-faces';
    parent.append(this.root);
  }

  update(mates: readonly ShownMate[], camera: THREE.Camera, dt: number): void {
    if (!mates.length) {
      if (this.faces.size) this.clear();
      return;
    }
    this.sinceLook += dt;
    if (this.sinceLook >= LOOK_EVERY) this.look();
    const { taken } = this;
    const { innerWidth: w, innerHeight: h } = window;
    taken.length = 0;
    for (const block of this.blocks) taken.push(block);
    for (const { unit, at, marked } of mates) {
      this.point.set(at.x, HEIGHT, at.z).project(camera);
      const x = ((this.point.x + 1) / 2) * w;
      const y = ((1 - this.point.y) / 2) * h;
      const inSight = x >= 0 && x <= w && y >= 0 && y <= h;
      const face = this.faces.get(unit) ?? this.create(unit);
      const hidden = inSight && (unit.alive || marked);
      if (face.el.hidden !== hidden) face.el.hidden = hidden;
      if (hidden) continue;
      const r = this.radius;
      // Where someone fell can be in sight. Their face still goes to the edge, out of the way.
      const far = inSight ? FAR : 1;
      const toward = { x: w / 2 + (x - w / 2) * far, y: h / 2 + (y - h / 2) * far };
      const spot = edgeSpot(toward, r, this.screen, taken);
      taken.push({ left: spot.x - r, right: spot.x + r, top: spot.y - r, bottom: spot.y + r });
      this.show(face, unit, spot.x, spot.y);
    }
  }

  private show(face: Face, unit: Unit, x: number, y: number): void {
    if (!(Math.abs(x - face.x) < 0.5 && Math.abs(y - face.y) < 0.5)) {
      face.x = x;
      face.y = y;
      face.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
    if (unit.hp !== face.health) {
      face.health = unit.hp;
      face.hp.style.transform = `scaleX(${unit.hp / unit.def.hp})`;
      face.el.classList.toggle('dead', !unit.alive);
    }
    const left = unit.alive ? 0 : Math.max(1, Math.ceil(RESPAWN.delay - unit.deadTime));
    if (left !== face.left) {
      face.left = left;
      face.count.textContent = left ? String(left) : '';
    }
  }

  private create(unit: Unit): Face {
    const key = CHAMPION_KEYS.find((k) => CHAMPIONS[k] === unit.def);
    const el = document.createElement('div');
    el.className = 'mate';
    el.innerHTML = `<i style="background-image:var(--face-${key})"></i><b></b><div class="hp"><div></div></div>`;
    this.root.append(el);
    const face: Face = {
      el,
      hp: el.querySelector<HTMLElement>('.hp > div')!,
      count: el.querySelector('b')!,
      health: NaN,
      left: NaN,
      x: NaN,
      y: NaN,
    };
    this.faces.set(unit, face);
    return face;
  }

  private look(): void {
    this.sinceLook = 0;
    this.screen = this.root.getBoundingClientRect();
    this.radius = parseFloat(getComputedStyle(this.root).fontSize) / 2;
    this.blocks = [...this.parent.querySelectorAll(BLOCKS)].map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0);
  }

  private clear(): void {
    this.faces.clear();
    this.root.replaceChildren();
    this.sinceLook = Infinity;
  }
}
