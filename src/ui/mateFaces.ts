import * as THREE from 'three';
import type { ShownMate } from '../render/matchView';
import type { Unit } from '../sim/unit';
import { edgeSpot, type Rect } from './edgeSpot';
import './mateFaces.css';
import { keyOf } from './scoreTable';

/** What the faces keep clear of. */
const BLOCKS = '.touch-controls .stick, .skill-icon, .settings .gear, .perf .line, .status, .respawn-count, .score-line, .teams-left, .trap-note, .kill-feed, .cancel-note, .start-count span, .lucky-note';
/** Seconds between two looks at where those are: asking the page every frame is slow. */
const LOOK_EVERY = 0.4;
/** The point of a unit that has to be on the screen, above the ground. */
const HEIGHT = 1;
/** Where the dead are, in pixels: at the left edge, below the settings button, one under the other. */
const DEAD = { left: 8, top: 62, gap: 6 };

/** The same golden rays as at the feet: the special is ready. */
const RAYS = `<svg class="rays" viewBox="-12 -12 24 24"><path d="M${Array.from({ length: 16 }, (_, i) => {
  const r = i % 2 ? 6 : 10;
  return `${(Math.sin((i * Math.PI) / 8) * r).toFixed(1)} ${(-Math.cos((i * Math.PI) / 8) * r).toFixed(1)}`;
}).join('L')}Z"/></svg>`;

interface Face {
  el: HTMLElement;
  hp: HTMLElement;
  count: HTMLElement;
  /** What it shows now. The page is only touched when it changes. */
  health: number;
  left: number;
  ready: boolean;
  /** Its place among the dead, or -1. It keeps it until it is back. */
  place: number;
  x: number;
  y: number;
}

/**
 * Small faces: team mates who are off the screen, at its edge with their HP, and the dead with
 * their countdown, always in the same place at the side, until they are back.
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
    const r = this.radius;
    for (const { unit } of mates) {
      const face = this.faces.get(unit) ?? this.create(unit);
      if (unit.alive) face.place = -1;
      else if (face.place < 0) face.place = this.freePlace();
      if (face.place < 0) continue;
      const x = this.screen.left + DEAD.left + r;
      const y = this.screen.top + DEAD.top + r + face.place * (2 * r + DEAD.gap);
      this.show(face, unit, x, y);
      taken.push({ left: x - r, right: x + r, top: y - r, bottom: y + r });
    }
    for (const { unit, at } of mates) {
      if (!unit.alive) continue;
      this.point.set(at.x, HEIGHT, at.z).project(camera);
      const x = ((this.point.x + 1) / 2) * w;
      const y = ((1 - this.point.y) / 2) * h;
      const face = this.faces.get(unit)!;
      if (x >= 0 && x <= w && y >= 0 && y <= h) {
        face.el.hidden = true;
        continue;
      }
      const spot = edgeSpot({ x, y }, r, this.screen, taken);
      taken.push({ left: spot.x - r, right: spot.x + r, top: spot.y - r, bottom: spot.y + r });
      this.show(face, unit, spot.x, spot.y);
    }
  }

  private freePlace(): number {
    for (let place = 0; ; place++) {
      let free = true;
      for (const face of this.faces.values()) if (face.place === place) free = false;
      if (free) return place;
    }
  }

  private show(face: Face, unit: Unit, x: number, y: number): void {
    face.el.hidden = false;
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
    const ready = unit.alive && unit.skillReady;
    if (ready !== face.ready) {
      face.ready = ready;
      face.el.classList.toggle('ready', ready);
    }
    const left = unit.alive ? 0 : Math.max(1, Math.ceil(unit.respawnDelay - unit.deadTime));
    if (left !== face.left) {
      face.left = left;
      face.count.textContent = left ? String(left) : '';
    }
  }

  private create(unit: Unit): Face {
    const el = document.createElement('div');
    el.className = 'mate';
    el.innerHTML = `<i style="background-image:var(--face-${keyOf(unit)})"></i><b></b><div class="hp"><div></div></div>${RAYS}`;
    this.root.append(el);
    const face: Face = {
      el,
      hp: el.querySelector<HTMLElement>('.hp > div')!,
      count: el.querySelector('b')!,
      health: NaN,
      left: NaN,
      ready: false,
      place: -1,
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
